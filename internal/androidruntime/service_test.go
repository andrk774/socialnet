package androidruntime

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeDriver struct {
	mu         sync.Mutex
	available  bool
	failStop   bool
	stopped    []string
	target     string
	startedApp App
}

func (d *fakeDriver) Available() bool { return d.available }
func (d *fakeDriver) Start(ctx context.Context, id string, a App) (string, error) {
	d.mu.Lock()
	d.startedApp = a
	d.mu.Unlock()
	return d.target, nil
}

func TestGuestRootApprovedImageAndCapabilities(t *testing.T) {
	s, d := fixture(t)
	rootRequest := func() *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", "/v1/sessions", strings.NewReader(fmt.Sprintf(`{"owner":%q,"login":%q,"app":"1","root":true}`, owner, login)))
		r.Header.Set("Authorization", "Bearer "+s.cfg.Key)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		return w
	}
	if w := rootRequest(); w.Code != 403 {
		t.Fatalf("unapproved root: %d", w.Code)
	}
	a := s.cfg.Apps["1"]
	a.RootImage = "example/root@sha256:" + strings.Repeat("c", 64)
	s.cfg.Apps["1"] = a
	caps := request(s, "GET", "/v1/capabilities", owner, login, "1")
	var c Capabilities
	if json.Unmarshal(caps.Body.Bytes(), &c) != nil || !c.KVM.Available || len(c.RootApps) != 1 {
		t.Fatal("missing capabilities")
	}
	w := rootRequest()
	if w.Code != 201 {
		t.Fatal(w.Code)
	}
	var response struct{ ID string }
	_ = json.Unmarshal(w.Body.Bytes(), &response)
	s.mu.Lock()
	done := s.sessions[response.ID].started
	s.mu.Unlock()
	<-done
	d.mu.Lock()
	selected := d.startedApp
	d.mu.Unlock()
	if selected.Image != a.RootImage || !selected.GuestRoot {
		t.Fatal("root image not selected")
	}
	// Root grants no access to another user's session.
	if w := request(s, "POST", "/v1/sessions/"+response.ID, strings.Repeat("d", 64), login, "1"); w.Code != 404 {
		t.Fatal("root bypassed owner binding")
	}
	cfg := s.cfg
	cfg.Apps = map[string]App{"1": {Image: a.Image, Activity: a.Activity, RootImage: "example/root:latest"}}
	if _, err := New(cfg, d); err == nil {
		t.Fatal("unpinned root image accepted")
	}
}
func (d *fakeDriver) Stop(id string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.stopped = append(d.stopped, id)
	if d.failStop {
		return fmt.Errorf("offline docker")
	}
	return nil
}
func fixture(t *testing.T) (*Service, *fakeDriver) {
	t.Helper()
	d := &fakeDriver{available: true, target: "http://127.0.0.1:12345"}
	s, e := New(Config{Origin: "https://android.example.test", Parent: "https://social.example.test", Key: strings.Repeat("secret", 8), MaxSessions: 2, Apps: map[string]App{"1": {Image: "example/android@sha256:" + strings.Repeat("a", 64), Activity: "com.example.app/.MainActivity"}}}, d)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(s.Close)
	return s, d
}
func request(s *Service, method, path, owner, login, app string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(fmt.Sprintf(`{"owner":%q,"login":%q,"app":%q}`, owner, login, app)))
	r.Header.Set("Authorization", "Bearer "+s.cfg.Key)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

var owner = strings.Repeat("a", 64)
var login = strings.Repeat("b", 64)

func start(t *testing.T, s *Service) string {
	t.Helper()
	w := request(s, "POST", "/v1/sessions", owner, login, "1")
	if w.Code != 201 {
		t.Fatalf("start: %d %s", w.Code, w.Body)
	}
	var r struct{ ID string }
	_ = json.Unmarshal(w.Body.Bytes(), &r)
	s.mu.Lock()
	done := s.sessions[r.ID].started
	s.mu.Unlock()
	<-done
	return r.ID
}
func TestOwnerLoginAndAppIsolation(t *testing.T) {
	s, _ := fixture(t)
	id := start(t, s)
	for _, v := range [][3]string{{strings.Repeat("c", 64), login, "1"}, {owner, strings.Repeat("d", 64), "1"}, {owner, login, "2"}} {
		for _, method := range []string{"POST", "DELETE"} {
			if r := request(s, method, "/v1/sessions/"+id, v[0], v[1], v[2]); r.Code != 404 {
				t.Fatalf("foreign session: %d", r.Code)
			}
		}
	}
	if r := request(s, "POST", "/v1/sessions/"+id, owner, login, "1"); r.Code != 200 {
		t.Fatal(r.Code)
	}
}
func TestCapacityAndUnavailable(t *testing.T) {
	s, d := fixture(t)
	start(t, s)
	if r := request(s, "POST", "/v1/sessions", owner, login, "1"); r.Code != 409 {
		t.Fatal(r.Code)
	}
	s.cfg.MaxSessions = 1
	if r := request(s, "POST", "/v1/sessions", strings.Repeat("c", 64), login, "1"); r.Code != 409 {
		t.Fatal(r.Code)
	}
	d.available = false
	if r := request(s, "GET", "/v1/health", owner, login, "1"); r.Code != 503 {
		t.Fatal(r.Code)
	}
}
func TestLeaseExpiryCannotBeRenewed(t *testing.T) {
	s, d := fixture(t)
	id := start(t, s)
	s.mu.Lock()
	s.sessions[id].lease = time.Now().Add(-time.Second)
	s.mu.Unlock()
	if r := request(s, "POST", "/v1/sessions/"+id, owner, login, "1"); r.Code != 404 {
		t.Fatal(r.Code)
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if len(d.stopped) == 0 {
		t.Fatal("expired instance not destroyed")
	}
}
func TestAbsoluteDeadlineAndFailedCleanupKeepCapacity(t *testing.T) {
	s, d := fixture(t)
	id := start(t, s)
	s.cfg.MaxSessions = 1
	s.mu.Lock()
	s.sessions[id].expires = time.Now().Add(-time.Second)
	s.mu.Unlock()
	d.failStop = true
	s.Sweep()
	if r := request(s, "POST", "/v1/sessions", strings.Repeat("c", 64), login, "1"); r.Code != 409 {
		t.Fatal("cleanup lost capacity slot")
	}
	d.failStop = false
	s.Sweep()
	s.mu.Lock()
	n := len(s.sessions)
	s.mu.Unlock()
	if n != 0 {
		t.Fatal(n)
	}
}
func TestServiceKeyAndApprovedApps(t *testing.T) {
	s, _ := fixture(t)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, httptest.NewRequest("GET", "/v1/health", nil))
	if w.Code != 401 {
		t.Fatal(w.Code)
	}
	if r := request(s, "POST", "/v1/sessions", owner, login, "999"); r.Code != 404 {
		t.Fatal(r.Code)
	}
}
func TestDisplayProxyIsolation(t *testing.T) {
	var gotPath, gotCookie, gotAuth string
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotCookie = r.Header.Get("Cookie")
		gotAuth = r.Header.Get("Authorization")
		w.Header().Set("Set-Cookie", "bad=1")
		fmt.Fprint(w, "screen")
	}))
	defer up.Close()
	s, d := fixture(t)
	d.target = up.URL
	id := start(t, s)
	r := httptest.NewRequest("GET", "/s/"+id+"/app/ui.js", nil)
	r.Header.Set("Cookie", "socialnet=private")
	r.Header.Set("Authorization", "Bearer socialnet-secret")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 200 || gotPath != "/app/ui.js" || gotCookie != "" || gotAuth != "" || w.Header().Get("Set-Cookie") != "" || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("proxy isolation: %d %s", w.Code, gotPath)
	}
	r = httptest.NewRequest("GET", "/s/"+id+"/websockify", nil)
	r.Header.Set("Upgrade", "websocket")
	r.Header.Set("Origin", "https://evil.example")
	w = httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
	request(s, "DELETE", "/v1/sessions/"+id, owner, login, "1")
	w = httptest.NewRecorder()
	s.ServeHTTP(w, httptest.NewRequest("GET", "/s/"+id+"/vnc.html", nil))
	if w.Code != 404 {
		t.Fatal("closed screen still accessible")
	}
}
func TestConfigurationRequiresSeparateHTTPSOriginAndPinnedImages(t *testing.T) {
	s, _ := fixture(t)
	c := s.cfg
	c.Origin = c.Parent
	if _, e := New(c, s.driver); e == nil {
		t.Fatal("same origin accepted")
	}
	c = s.cfg
	c.Apps = map[string]App{"1": {Image: "android:latest", Activity: "com.example/.Main"}}
	if _, e := New(c, s.driver); e == nil {
		t.Fatal("mutable image accepted")
	}
}
