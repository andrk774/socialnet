package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBrowserOIDCCompletion(t *testing.T) {
	w := httptest.NewRecorder()
	(&Server{}).finishBrowserOIDC(w)
	if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatal("OIDC completion must be an uncached same-origin document")
	}
	if w.Header().Get("Location") != "" || !strings.Contains(w.Header().Get("Content-Security-Policy"), "script-src 'self'") || strings.Contains(w.Header().Get("Content-Security-Policy"), "unsafe-inline") {
		t.Fatal("completion must execute only its self-hosted module before navigation")
	}
	if !strings.Contains(w.Body.String(), `src="/static/app/oidccomplete.js"`) || strings.Contains(w.Body.String(), "access_token") {
		t.Fatal("completion must not expose authentication tokens")
	}
}
