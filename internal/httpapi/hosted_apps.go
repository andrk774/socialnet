package httpapi

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

type hostedTicket struct {
	App     int64  `json:"app"`
	User    int64  `json:"user"`
	Session string `json:"session"`
	Expires int64  `json:"expires"`
}

func (s *Server) hostedSignature(payload string) []byte {
	m := hmac.New(sha256.New, s.cfg.JWTSecret)
	m.Write([]byte("hosted-app-v1:" + payload))
	return m.Sum(nil)
}

func (s *Server) handleHostedLaunch(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	v := viewerFrom(r.Context())
	if v.API || v.SID == "" {
		writeError(w, 403, "forbidden", "user session required")
		return
	}
	a, err := readListing(s.store.Pool().QueryRow(r.Context(), `SELECT `+listingCols+` FROM oauth_apps a JOIN users u ON u.id=a.owner_id LEFT JOIN app_listings l ON l.app_id=a.id WHERE a.id=$2 AND u.banned_at IS NULL`, v.ID, id))
	if err != nil || a.HostedCode == nil || (!a.Published && a.OwnerID != v.ID && !a.Editor) {
		writeError(w, 404, "not_found", "app not found")
		return
	}
	writeJSON(w, 200, map[string]string{"url": s.hostedLaunchURL(id, v)})
}

func (s *Server) hostedLaunchURL(id int64, v viewer) string {
	data, _ := json.Marshal(hostedTicket{id, v.ID, v.SID, time.Now().Add(5 * time.Minute).Unix()})
	payload := base64.RawURLEncoding.EncodeToString(data)
	ticket := payload + "." + base64.RawURLEncoding.EncodeToString(s.hostedSignature(payload))
	return fmt.Sprintf("/mini-app-content/%d?ticket=%s", id, ticket)
}

func (s *Server) handleHostedContent(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	raw := r.URL.Query().Get("ticket")
	if pathTicket := chi.URLParam(r, "ticket"); pathTicket != "" {
		raw = pathTicket
	}
	payload, signature, found := strings.Cut(raw, ".")
	sig, err := base64.RawURLEncoding.DecodeString(signature)
	if len(raw) > 2048 || !found || err != nil || !hmac.Equal(sig, s.hostedSignature(payload)) {
		writeError(w, 403, "invalid_ticket", "open the app again")
		return
	}
	data, err := base64.RawURLEncoding.DecodeString(payload)
	var ticket hostedTicket
	if err != nil || json.Unmarshal(data, &ticket) != nil || ticket.App != id || ticket.Expires <= time.Now().Unix() {
		writeError(w, 403, "invalid_ticket", "open the app again")
		return
	}
	_, banned, active, _, _, err := s.store.AuthInfo(r.Context(), ticket.User, ticket.Session)
	if err != nil || banned || !active {
		writeError(w, 403, "invalid_ticket", "session ended")
		return
	}
	a, err := readListing(s.store.Pool().QueryRow(r.Context(), `SELECT `+listingCols+` FROM oauth_apps a JOIN users u ON u.id=a.owner_id LEFT JOIN app_listings l ON l.app_id=a.id WHERE a.id=$2 AND u.banned_at IS NULL`, ticket.User, id))
	if err != nil || a.HostedCode == nil || (!a.Published && a.OwnerID != ticket.User && !a.Editor) {
		writeError(w, 404, "not_found", "app not found")
		return
	}
	if chi.URLParam(r, "ticket") != "" {
		serveHostedFile(w, r, a.HostedCode, chi.URLParam(r, "*"))
		return
	}
	if len(a.HostedCode.Files) > 0 {
		// #nosec G710 -- fixed same-origin prefix, numeric app ID, signed capability and escaped entry path; no client origin.
		http.Redirect(w, r, hostedEntryURL(fmt.Sprintf("/mini-app-files/%d/%s/", id, raw), a.HostedCode), http.StatusFound)
		return
	}
	serveHostedApp(w, a)
}

type hostedCode struct {
	HTML  string       `json:"html"`
	Entry string       `json:"entry,omitempty"`
	Files []hostedFile `json:"files,omitempty"`
	CSS   string       `json:"css"`
	JS    string       `json:"js"`
}

// Both the HTTP response and the embedding frame enforce an opaque origin.
// Never serve author code as a same-origin document with account privileges.
func serveHostedApp(w http.ResponseWriter, a appListing) {
	hostedHeaders(w)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	c := a.HostedCode
	// Data URLs keep closing tags in CSS/JS from escaping their own containers.
	css := base64.StdEncoding.EncodeToString([]byte(c.CSS))
	js := base64.StdEncoding.EncodeToString([]byte(c.JS))
	_, _ = fmt.Fprintf(w, "<!doctype html><html lang=\"ru\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>%s</title><link rel=\"stylesheet\" href=\"data:text/css;base64,%s\"></head><body>%s<script src=\"data:text/javascript;base64,%s\"></script></body></html>", html.EscapeString(a.Name), css, c.HTML, js)
}
