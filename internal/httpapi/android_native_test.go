package httpapi

import (
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"testing"
)

func TestAndroidNativeSmoke(t *testing.T) {
	if os.Getenv("ANDROID_NATIVE_SMOKE") != "1" {
		t.Skip("opt-in Android emulator test")
	}
	ts, _, _ := setupFull(t, 1000)
	var offline atomic.Bool
	original := ts.Config.Handler
	ts.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/__native/offline" {
			offline.Store(r.URL.Query().Get("enabled") == "1")
			w.WriteHeader(204)
			return
		}
		if offline.Load() {
			http.Error(w, "test outage", http.StatusServiceUnavailable)
			return
		}
		original.ServeHTTP(w, r)
	})
	alice, bob := register(t, ts, "nativealice"), register(t, ts, "nativebob")
	bob.req("POST", p("/users/%d/messages", alice.ID), map[string]any{"body": "Native fixture message"}, 201)
	u, _ := url.Parse(ts.URL)
	script, _ := filepath.Abs("../../android-native/scripts/smoke.py")
	cmd := exec.Command(os.Getenv("PYTHON_EXE"), script, u.Port())
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
	t.Log(string(out))
	// The fixture access token has a short lifetime; the UI scenario can exceed it.
	code, session := alice.do("POST", p("/auth/login"), "", map[string]any{"email": "nativealice@example.com", "password": "password-nativealice"})
	if code != 200 {
		t.Fatalf("fixture re-login: %d", code)
	}
	alice.Token = session["access_token"].(string)
	convs := items(alice.req("GET", p("/conversations"), nil, 200))
	conv := int64(convs[0].(map[string]any)["id"].(float64))
	messages := items(alice.req("GET", p("/conversations/%d/messages", conv), nil, 200))
	count := 0
	attachments := 0
	for _, raw := range messages {
		m := raw.(map[string]any)
		if a, ok := m["attachments"].([]any); ok {
			attachments += len(a)
		}
		if m["body"] == "Hello-from-native" {
			count++
		}
	}
	if attachments != 1 {
		t.Fatalf("expected one native attachment, got %d", attachments)
	}
	if count != 1 {
		t.Fatalf("outbox produced %d messages", count)
	}
}
