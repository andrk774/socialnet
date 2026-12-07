package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"socialnet/internal/config"
	"strconv"
	"strings"
	"testing"
)

func TestAndroidRuntimeAccessAndSessionBinding(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "androidowner"), register(t, ts, "androidother")
	id := idOf(a.req("POST", p("/app-directory/nocode"), map[string]string{"name": "Android app", "category": "Инструменты"}, 201))
	endpoint := p("/app-directory/%d/android", id)
	if got := a.req("GET", endpoint, nil, 200); got["available"] != false {
		t.Fatal("unconfigured runtime exposed")
	}
	a.req("POST", endpoint, map[string]string{}, 503)
	var last map[string]any
	calls := 0
	provider := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Header.Get("Authorization") != "Bearer "+strings.Repeat("k", 32) {
			t.Error("missing service authentication")
		}
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/v1/capabilities" {
			fmt.Fprintf(w, `{"available":true,"kvm":{"available":true,"reason":"ready"},"root_apps":["%d"],"max_sessions":1}`, id)
			return
		}
		_ = json.NewDecoder(r.Body).Decode(&last)
		fmt.Fprint(w, `{"id":"`+strings.Repeat("a", 64)+`","state":"starting"}`)
	}))
	defer provider.Close()
	old := runtimeHTTP
	runtimeHTTP = provider.Client()
	t.Cleanup(func() { runtimeHTTP = old })
	s.cfg.AndroidRuntime = config.AndroidRuntime{URL: provider.URL, Key: strings.Repeat("k", 32), AppIDs: strconv.FormatInt(id, 10)}
	b.req("GET", endpoint, nil, 404)
	if calls != 0 {
		t.Fatal("private app reached worker")
	}
	a.req("GET", endpoint, nil, 200)
	a.req("POST", endpoint, map[string]string{}, 200)
	if !runtimeID.MatchString(last["owner"].(string)) || !runtimeID.MatchString(last["login"].(string)) || last["owner"] == last["login"] || last["app"] != strconv.FormatInt(id, 10) {
		t.Fatal("invalid scoped identities")
	}
	a.req("PUT", p("/admin/android-runtime"), map[string]bool{"enabled": true, "root_enabled": true}, 403)
	a.req("POST", endpoint, map[string]bool{"root": true}, 403)
	if _, err := s.store.Pool().Exec(t.Context(), `INSERT INTO android_runtime_settings VALUES(true,true,true)`); err != nil {
		t.Fatal(err)
	}
	if got := a.req("GET", endpoint, nil, 200); got["root_available"] != true {
		t.Fatal("ordinary user root hidden")
	}
	a.req("POST", endpoint, map[string]bool{"root": true}, 200)
	if last["root"] != true {
		t.Fatal("guest root not forwarded")
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE android_runtime_settings SET enabled=false,root_enabled=false`); err != nil {
		t.Fatal(err)
	}
	a.req("POST", endpoint, map[string]bool{"root": true}, 403)
	a.req("DELETE", endpoint+"/"+strings.Repeat("a", 64), nil, 200)
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE android_runtime_settings SET enabled=true`); err != nil {
		t.Fatal(err)
	}
	a.req("POST", endpoint+"/bad-id", map[string]string{}, 404)
	// API bearer tokens and revoked sessions must not create/renew Android sessions.
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	a.req("POST", endpoint+"/"+strings.Repeat("a", 64), map[string]string{}, 401)
}
