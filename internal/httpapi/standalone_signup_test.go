package httpapi

import (
	"net/http"
	"testing"

	"socialnet/internal/config"
)

// A local account is usable from a new client with every external IdP disabled.
func TestStandaloneSignup(t *testing.T) {
	ts, srv, _ := setupFull(t, 100)
	srv.cfg.Identity = config.IdentityConfig{Mode: "standalone"}
	code, options := newClient(t, ts.URL).do("GET", p("/auth/providers"), "", nil)
	providers, ok := options["providers"].([]any)
	if code != http.StatusOK || options["local"] != true || !ok || len(providers) != 0 {
		t.Fatalf("expected local registration without providers (status %d)", code)
	}
	user := register(t, ts, "dark774")
	for _, id := range []string{"dark774", "@dark774", "dark774@example.com"} {
		client := newClient(t, ts.URL)
		status, out := client.do("POST", p("/auth/login"), "", map[string]any{"email": id, "password": "password-dark774"})
		token, ok := out["access_token"].(string)
		if status != http.StatusOK || !ok || token == "" {
			t.Fatalf("standalone login via %q failed (%d)", id, status)
		}
		status, profile := client.do("GET", p("/users/me"), token, nil)
		if status != http.StatusOK || profile["id"] != float64(user.ID) {
			t.Fatalf("incorrect profile via %q", id)
		}
	}
}
