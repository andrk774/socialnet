package httpapi

import (
	"net/http"
	"net/http/httptest"
	"socialnet/internal/config"
	"testing"
)

func TestIdentityPolicy(t *testing.T) {
	for _, mode := range []string{"standalone", "hybrid", "ecosystem"} {
		s := &Server{cfg: config.Config{Identity: config.IdentityConfig{Mode: mode}}}
		for _, path := range []string{"/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/qr/poll", "/api/v1/auth/password/reset", "/api/v1/auth/2fa/verify", "/api/v1/oauth/token"} {
			w := httptest.NewRecorder()
			s.identityPolicy(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })).ServeHTTP(w, httptest.NewRequest("POST", path, nil))
			want := 204
			if mode == "ecosystem" {
				want = 403
			}
			if w.Code != want {
				t.Fatalf("%s %s: %d", mode, path, w.Code)
			}
		}
		w := httptest.NewRecorder()
		s.identityPolicy(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })).ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/auth/providers", nil))
		if w.Code != 204 {
			t.Fatal("options blocked")
		}
	}
}
func TestIdentityRandom(t *testing.T) {
	a, b := oidcRandom(), oidcRandom()
	if len(a) != 43 || a == b || len(oidcHash(a)) != 32 {
		t.Fatal("bad transaction entropy")
	}
}
