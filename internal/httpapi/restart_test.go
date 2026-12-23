package httpapi

import (
	"log/slog"
	"net/http/httptest"
	"os"
	"socialnet/internal/config"
	"socialnet/internal/db"
	"socialnet/internal/store"
	"testing"
	"time"
)

func TestRecoveryAfterRestart(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	// setupFull uses a disposable test database. Close both the HTTP server and
	// its pool, then start a fresh instance on the same state and sign in again.
	first, s, _ := setupFull(t, 100)
	s.cfg.Identity = config.IdentityConfig{Mode: "standalone"}
	u := register(t, first, "dark774")
	u.req("POST", p("/posts"), map[string]any{"text": "offline test 2026"}, 201)
	v := register(t, first, "peer774")
	befriend(t, u, v)
	before := v.req("GET", p("/feed"), nil, 200)
	if len(items(before)) == 0 {
		t.Fatal("expected a post")
	}
	id := idOf(items(before)[0].(map[string]any))
	first.Close()
	s.store.Pool().Close()
	pool, err := db.Connect(t.Context(), url, 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err = db.Migrate(t.Context(), pool); err != nil {
		t.Fatal(err)
	}
	server, err := New(s.cfg, store.New(pool), slog.New(&failOnError{t: t}))
	if err != nil {
		t.Fatal(err)
	}
	second := httptest.NewServer(server.Router())
	defer second.Close()
	c := newClient(t, second.URL)
	code, out := c.do("POST", p("/auth/login"), "", map[string]any{"email": "peer774", "password": "password-peer774"})
	if code != 200 {
		t.Fatal("relogin failed", code)
	}
	code, after := c.do("GET", p("/feed"), out["access_token"].(string), nil)
	if code != 200 || len(items(before)) != len(items(after)) || idOf(items(after)[0].(map[string]any)) != id {
		t.Fatal("post changed after restart")
	}
	t.Log("PASS standalone registration, friendship, post, new API and connection pool, login and same post in feed")
}
