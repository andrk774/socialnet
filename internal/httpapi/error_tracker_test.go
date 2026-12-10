package httpapi

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestErrorTracker(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	admin := register(t, ts, "error_admin")
	user := register(t, ts, "error_user")
	if e := setTestRole(t, srv, admin.ID, "admin"); e != nil {
		t.Fatal(e)
	}
	event := map[string]any{"type": "TypeError", "component": "music", "frames": []string{"/static/app/music.js:123:45"}}
	for range 2 {
		user.req("POST", p("/error-events"), event, 204)
	}
	user.req("GET", p("/error-groups"), nil, 403)
	groups := items(admin.req("GET", p("/error-groups"), nil, 200))
	if len(groups) != 1 {
		t.Fatal(groups)
	}
	group := groups[0].(map[string]any)
	if group["occurrences"] != float64(2) {
		t.Fatal(group)
	}
	fp := group["fingerprint"].(string)
	admin.req("POST", p("/error-groups/%s/resolve", fp), nil, 204)
	user.req("POST", p("/error-events"), event, 204)
	groups = items(admin.req("GET", p("/error-groups"), nil, 200))
	group = groups[0].(map[string]any)
	if group["occurrences"] != float64(3) || group["resolved_at"] != nil {
		t.Fatal(group)
	}
	event["frames"] = []string{"https://example.test/private?token=secret"}
	user.req("POST", p("/error-events"), event, 422)
	srv.log = slog.New(slog.NewTextHandler(io.Discard, nil))
	handler := srv.recoverExceptions(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { panic("private text secret-email@example.test") }))
	for range 2 {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", "/private-id?token=hidden", nil))
		if w.Code != 500 || strings.Contains(w.Body.String(), "private") {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	var raw string
	if e := srv.store.Pool().QueryRow(t.Context(), `SELECT jsonb_agg(error_groups)::text FROM error_groups`).Scan(&raw); e != nil {
		t.Fatal(e)
	}
	if strings.Contains(raw, "secret-email") || strings.Contains(raw, "hidden") || strings.Contains(raw, "private-id") {
		t.Fatal("private exception context stored")
	}
	var count int
	if e := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM error_groups WHERE source='server' AND occurrences=2`).Scan(&count); e != nil || count != 1 {
		t.Fatalf("panic grouping: %d %v", count, e)
	}
}
