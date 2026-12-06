// Package androidruntime manages short-lived, private Android screen sessions.
// It runs only on a dedicated execution host; SocialNet never gets a Docker socket.
package androidruntime

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

type App struct {
	Image     string `json:"image"`
	Activity  string `json:"activity"`
	RootImage string `json:"root_image,omitempty"`
	GuestRoot bool   `json:"-"`
}
type Config struct {
	Origin      string         `json:"origin"`
	Parent      string         `json:"parent"`
	MaxSessions int            `json:"max_sessions"`
	Apps        map[string]App `json:"apps"`
	Key         string         `json:"-"`
}
type Driver interface {
	Available() bool
	Start(context.Context, string, App) (string, error)
	Stop(string) error
}
type session struct {
	id, owner, login, app, state, target string
	expires, lease                       time.Time
	cancel                               context.CancelFunc
	started                              chan struct{}
}
type Service struct {
	cfg      Config
	driver   Driver
	mu       sync.Mutex
	sessions map[string]*session
	now      func() time.Time
}

var safeID = regexp.MustCompile(`^[a-f0-9]{64}$`)
var appID = regexp.MustCompile(`^[1-9][0-9]*$`)
var imageID = regexp.MustCompile(`^[a-zA-Z0-9./:_-]+@sha256:[a-f0-9]{64}$`)
var activityID = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_.]+/[a-zA-Z0-9_.]+$`)

func New(cfg Config, d Driver) (*Service, error) {
	origin, e := url.Parse(cfg.Origin)
	parent, p := url.Parse(cfg.Parent)
	valid := func(u *url.URL) bool {
		return u != nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && u.RawQuery == "" && u.Fragment == "" && (u.Path == "" || u.Path == "/")
	}
	if e != nil || p != nil || !valid(origin) || !valid(parent) || origin.Host == parent.Host || len(cfg.Key) < 32 || cfg.MaxSessions < 1 || cfg.MaxSessions > 20 {
		return nil, fmt.Errorf("invalid Android runtime configuration")
	}
	cfg.Origin = strings.TrimRight(cfg.Origin, "/")
	cfg.Parent = strings.TrimRight(cfg.Parent, "/")
	for id, a := range cfg.Apps {
		if !appID.MatchString(id) || !imageID.MatchString(a.Image) || !activityID.MatchString(a.Activity) || (a.RootImage != "" && !imageID.MatchString(a.RootImage)) {
			return nil, fmt.Errorf("invalid approved Android app %s", id)
		}
	}
	return &Service{cfg: cfg, driver: d, sessions: map[string]*session{}, now: time.Now}, nil
}
func randomID() string {
	b := make([]byte, 32)
	if _, e := rand.Read(b); e != nil {
		panic(e)
	}
	return hex.EncodeToString(b)
}
func jsonReply(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
func (s *Service) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' "+strings.Replace(s.cfg.Origin, "https:", "wss:", 1)+"; object-src 'none'; base-uri 'none'; frame-ancestors "+s.cfg.Parent)
	if strings.HasPrefix(r.URL.Path, "/s/") {
		s.screen(w, r)
		return
	}
	if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.cfg.Key)) != 1 {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	if r.URL.Path == "/v1/health" && r.Method == "GET" {
		if !s.driver.Available() {
			jsonReply(w, 503, map[string]bool{"available": false})
			return
		}
		jsonReply(w, 200, map[string]bool{"available": true})
		return
	}
	if r.URL.Path == "/v1/capabilities" && r.Method == "GET" {
		jsonReply(w, 200, s.capabilities())
		return
	}
	if r.URL.Path != "/v1/sessions" && !strings.HasPrefix(r.URL.Path, "/v1/sessions/") {
		http.NotFound(w, r)
		return
	}
	if r.Method != "POST" && r.Method != "DELETE" {
		http.Error(w, "method", http.StatusMethodNotAllowed)
		return
	}
	var req struct {
		Owner, Login, App string
		Root              bool
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&req) != nil || !safeID.MatchString(req.Owner) || !safeID.MatchString(req.Login) || !appID.MatchString(req.App) {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/v1/sessions/")
	if r.URL.Path == "/v1/sessions" {
		if r.Method != "POST" {
			http.Error(w, "method", http.StatusMethodNotAllowed)
			return
		}
		a, ok := s.cfg.Apps[req.App]
		if !ok {
			http.NotFound(w, r)
			return
		}
		if req.Root {
			if a.RootImage == "" {
				http.Error(w, "guest root unavailable", http.StatusForbidden)
				return
			}
			a.Image = a.RootImage
			a.GuestRoot = true
		}
		if !s.driver.Available() {
			http.Error(w, "runtime unavailable", http.StatusServiceUnavailable)
			return
		}
		s.mu.Lock()
		if len(s.sessions) >= s.cfg.MaxSessions {
			s.mu.Unlock()
			http.Error(w, "capacity", http.StatusConflict)
			return
		}
		for _, existing := range s.sessions {
			if existing.owner == req.Owner {
				s.mu.Unlock()
				http.Error(w, "session exists", http.StatusConflict)
				return
			}
		}
		ctx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
		x := &session{id: randomID(), owner: req.Owner, login: req.Login, app: req.App, state: "starting", expires: s.now().Add(15 * time.Minute), lease: s.now().Add(60 * time.Second), cancel: cancel, started: make(chan struct{})}
		s.sessions[x.id] = x
		response := s.response(x)
		s.mu.Unlock()
		go func() {
			defer close(x.started)
			target, err := s.driver.Start(ctx, x.id, a)
			cancel()
			s.mu.Lock()
			active := s.sessions[x.id] == x && x.state == "starting"
			if active {
				if err == nil {
					x.target = target
					x.state = "ready"
				} else {
					x.state = "failed"
				}
			}
			s.mu.Unlock()
			if !active || err != nil {
				_ = s.driver.Stop(x.id)
			}
		}()
		jsonReply(w, 201, response)
		return
	}
	if !safeID.MatchString(id) {
		http.NotFound(w, r)
		return
	}
	s.mu.Lock()
	x := s.sessions[id]
	if x == nil || x.owner != req.Owner || x.login != req.Login || x.app != req.App {
		s.mu.Unlock()
		http.NotFound(w, r)
		return
	}
	if r.Method == "DELETE" {
		s.mu.Unlock()
		if s.retire(id) != nil {
			http.Error(w, "cleanup pending", http.StatusServiceUnavailable)
			return
		}
		jsonReply(w, 200, map[string]string{"state": "stopped"})
		return
	}
	if x.state == "stopping" || !s.now().Before(x.expires) || !s.now().Before(x.lease) {
		s.mu.Unlock()
		_ = s.retire(id)
		http.NotFound(w, r)
		return
	}
	x.lease = s.now().Add(60 * time.Second)
	response := s.response(x)
	s.mu.Unlock()
	jsonReply(w, 200, response)
}
func (s *Service) response(x *session) map[string]any {
	result := map[string]any{"id": x.id, "state": x.state, "expires_at": x.expires.UTC().Format(time.RFC3339)}
	if x.state == "ready" {
		result["view_url"] = s.cfg.Origin + "/s/" + x.id + "/vnc.html?autoconnect=true&resize=scale&path=" + url.QueryEscape("s/"+x.id+"/websockify")
	}
	return result
}
func (s *Service) screen(w http.ResponseWriter, r *http.Request) {
	// Capability is scoped to one Android display, never a SocialNet credential.
	// Do not enable URL/access logging on this dedicated origin.
	parts := strings.SplitN(strings.TrimPrefix(r.URL.Path, "/s/"), "/", 2)
	if r.Method != "GET" || len(parts) != 2 || !safeID.MatchString(parts[0]) {
		http.NotFound(w, r)
		return
	}
	// noVNC opens a WebSocket from its own origin, never from an arbitrary site.
	if strings.EqualFold(r.Header.Get("Upgrade"), "websocket") && r.Header.Get("Origin") != s.cfg.Origin {
		http.Error(w, "origin", http.StatusForbidden)
		return
	}
	s.mu.Lock()
	x := s.sessions[parts[0]]
	target := ""
	if x != nil && x.state == "ready" && s.now().Before(x.lease) && s.now().Before(x.expires) {
		target = x.target
	}
	s.mu.Unlock()
	if target == "" {
		http.NotFound(w, r)
		return
	}
	u, err := url.Parse(target)
	if err != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" {
		http.Error(w, "upstream", http.StatusBadGateway)
		return
	}
	proxy := &httputil.ReverseProxy{}
	proxy.Rewrite = func(pr *httputil.ProxyRequest) {
		pr.SetURL(u)
		req := pr.Out
		req.URL.Path = "/" + parts[1]
		req.URL.RawPath = ""
		req.Header.Del("Cookie")
		req.Header.Del("Authorization")
		req.Header.Del("Referer")
	}
	proxy.ModifyResponse = func(res *http.Response) error {
		res.Header.Del("Set-Cookie")
		res.Header.Del("X-Frame-Options")
		res.Header.Set("Cache-Control", "no-store")
		res.Header.Set("Referrer-Policy", "no-referrer")
		res.Header.Set("Content-Security-Policy", w.Header().Get("Content-Security-Policy"))
		return nil
	}
	proxy.ErrorHandler = func(w http.ResponseWriter, _ *http.Request, _ error) {
		http.Error(w, "Android display unavailable", http.StatusBadGateway)
	}
	proxy.ServeHTTP(w, r)
}

// Sweep closes upstream connections by destroying the Android instance.
func (s *Service) Sweep() {
	s.mu.Lock()
	expired := []string{}
	for id, x := range s.sessions {
		if x.state == "stopping" || !s.now().Before(x.expires) || !s.now().Before(x.lease) {
			expired = append(expired, id)
		}
	}
	s.mu.Unlock()
	for _, id := range expired {
		_ = s.retire(id)
	}
}
func (s *Service) Close() {
	s.mu.Lock()
	ids := []string{}
	for id, x := range s.sessions {
		x.cancel()
		ids = append(ids, id)
	}
	s.mu.Unlock()
	for _, id := range ids {
		_ = s.retire(id)
	}
}

// Failed cleanup keeps its capacity slot; admitting another VM would exceed the quota.
func (s *Service) retire(id string) error {
	s.mu.Lock()
	x := s.sessions[id]
	if x == nil {
		s.mu.Unlock()
		return nil
	}
	x.state = "stopping"
	x.cancel()
	s.mu.Unlock()
	if x.started != nil {
		select {
		case <-x.started:
		case <-time.After(3 * time.Second):
			return fmt.Errorf("launch cancellation pending")
		}
	}
	err := s.driver.Stop(id)
	if err == nil {
		s.mu.Lock()
		if s.sessions[id] == x {
			delete(s.sessions, id)
		}
		s.mu.Unlock()
	}
	return err
}
