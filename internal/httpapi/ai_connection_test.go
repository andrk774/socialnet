package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestAIConnectionBudgetAndReplay(t *testing.T) {
	s, admin, user, _, _ := setupWallet(t)
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("Authorization") != "Bearer test-key" || r.Header.Get("X-Mango-User") == "" || r.Header.Get("Idempotency-Key") == "" {
			t.Error("missing scoped gateway headers")
		}
		var b map[string]any
		json.NewDecoder(r.Body).Decode(&b)
		if b["model"] != "test-model" {
			t.Error("wrong model")
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"choices":[{"message":{"content":"OK"}}]}`))
	}))
	defer upstream.Close()
	t.Setenv("SOCIAL_AI_GATEWAY_URL", upstream.URL+"/v1")
	settings := map[string]any{"mode": "gateway", "provider": "yandex", "base_url": upstream.URL + "/v1", "text_model": "test-model", "api_key": "test-key", "allow_users": true, "monthly_microusd": 200, "request_microusd": 100}
	user.req("PUT", p("/admin/ai"), settings, 403)
	admin.req("PUT", p("/admin/ai"), settings, 204)
	user.req("POST", p("/ai/generate"), map[string]string{"kind": "chat", "prompt": "hello", "request_id": "one"}, 200)
	user.req("POST", p("/ai/generate"), map[string]string{"kind": "chat", "prompt": "hello", "request_id": "one"}, 429)
	admin.req("POST", p("/admin/ai/test"), map[string]string{"kind": "text"}, 200)
	user.req("POST", p("/ai/generate"), map[string]string{"kind": "chat", "prompt": "hello", "request_id": "two"}, 429)
	if calls.Load() != 2 {
		t.Fatal("extra provider requests", calls.Load())
	}
	var reserved int64
	if e := s.store.Pool().QueryRow(t.Context(), "SELECT sum(reserved_microusd) FROM ai_requests").Scan(&reserved); e != nil || reserved != 200 {
		t.Fatal(reserved, e)
	}
	settings["base_url"] = upstream.URL + "/other"
	admin.req("PUT", p("/admin/ai"), settings, 422)
	settings["base_url"] = upstream.URL + "/v1"
	settings["mode"] = "off"
	settings["base_url"] = "https://api.openai.com/v1"
	admin.req("PUT", p("/admin/ai"), settings, 204)
	if user.req("GET", p("/ai/status"), nil, 200)["text"] != false {
		t.Fatal("off mode visible")
	}
}
