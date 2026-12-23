package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestChatTranslationAndPublication(t *testing.T) {
	s, admin, author, reader, _ := setupWallet(t)
	send := func(body string) map[string]any {
		return author.req("POST", p("/users/%d/messages", reader.ID), map[string]any{"body": body}, 201)
	}
	previous := send("Never sent")
	conv := int64(previous["conversation_id"].(float64))
	settings := p("/conversations/%d/translation", conv)
	path := func(m map[string]any) string {
		return p("/conversations/%d/messages/%d/translate", conv, int64(m["id"].(float64)))
	}
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		var body aiTextRequest
		err := json.NewDecoder(r.Body).Decode(&body)
		if err != nil || len(body.Messages) != 2 || body.Messages[0].Role != "system" || body.Messages[1].Role != "user" || r.URL.Path != "/v1/chat/completions" {
			t.Errorf("unexpected gateway payload: %v %v", body, err)
			w.WriteHeader(400)
			return
		}
		if header := r.Header.Get("Idempotency-Key"); header == "" || r.Header.Get("X-Mango-User") == "" {
			t.Error("missing gateway scope")
		}
		switch body.Messages[1].Content {
		case "Hello":
			if !strings.Contains(body.Messages[0].Content, "Russian") {
				t.Error("missing translation target")
			}
		case "Draft brief":
			if !strings.Contains(body.Messages[0].Content, "post draft") {
				t.Error("wrong system prompt")
			}
		case "Revoke now":
			if _, err = s.store.Pool().Exec(t.Context(), `UPDATE conversation_state SET ai_translate_since=NULL WHERE conversation_id=$1 AND user_id=$2`, conv, author.ID); err != nil {
				t.Error(err)
			}
		default:
			t.Error("unconsented text or extra context")
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"Привет"}}]}`))
	}))
	defer upstream.Close()
	grant := map[string]bool{"consent": true}
	request := map[string]any{"target": "ru", "consent": true}
	if author.req("GET", settings, nil, 200)["available"] != false {
		t.Fatal("disabled service shown")
	}
	author.req("PUT", settings, grant, 403)
	t.Setenv("SOCIAL_AI_GATEWAY_URL", upstream.URL+"/v1")
	cfg := map[string]any{"mode": "gateway", "provider": "compatible", "base_url": upstream.URL + "/v1", "api_key": "test-only", "text_model": "test-model", "allow_users": true}
	admin.req("PUT", p("/admin/ai"), cfg, 204)
	admin.req("GET", settings, nil, 404)
	admin.req("PUT", settings, grant, 404)
	if current := author.req("GET", settings, nil, 200); current["available"] != true || current["consent"] != false {
		t.Fatal("expected opt-in", current)
	}
	reader.req("POST", path(previous), request, 404)
	author.req("PUT", settings, grant, 204)
	reader.req("POST", path(previous), request, 404)
	reader.req("POST", path(send("https://cloud.example.com/s/demo")), request, 404)
	m := send("Hello")
	author.req("PUT", settings, grant, 204)
	admin.req("POST", path(m), request, 404)
	author.req("POST", path(m), request, 404)
	reader.req("POST", path(m), map[string]any{"target": "ru"}, 422)
	reader.req("POST", path(m), map[string]any{"target": "xx", "consent": true}, 422)
	if calls.Load() != 0 {
		t.Fatal("unexpected provider calls")
	}
	if got := reader.req("POST", path(m), request, 200); got["text"] != "Привет" {
		t.Fatal(got)
	}
	reader.req("POST", path(m), request, 429)
	deleted := send("Deleted")
	author.req("DELETE", strings.TrimSuffix(path(deleted), "/translate"), nil, 200)
	reader.req("POST", path(deleted), request, 404)
	reader.req("POST", path(send("Revoke now")), request, 404)
	if author.req("GET", settings, nil, 200)["consent"] != false {
		t.Error("grant still active")
	}
	author.req("PUT", settings, grant, 204)
	blocked := send("Encrypted chat")
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE conversations SET has_encrypted=TRUE WHERE id=$1`, conv); err != nil {
		t.Fatal(err)
	}
	reader.req("POST", path(blocked), request, 404)
	author.req("PUT", settings, grant, 403)
	author.req("PUT", settings, map[string]bool{"consent": false}, 204)

	brief := map[string]any{"kind": "publication", "prompt": "Draft brief", "request_id": "post-test"}
	reader.req("POST", p("/ai/generate"), brief, 200)
	reader.req("POST", p("/ai/generate"), brief, 429)
	brief["history"] = []map[string]string{{"role": "user", "content": "extra"}, {"role": "assistant", "content": "no"}}
	reader.req("POST", p("/ai/generate"), brief, 422)
	if calls.Load() != 3 {
		t.Fatal("unexpected request count", calls.Load())
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE ai_usage SET calls=30 WHERE user_id=$1 AND kind='text'`, reader.ID); err != nil {
		t.Fatal(err)
	}
	reader.req("POST", p("/ai/generate"), map[string]any{"kind": "publication", "prompt": "Draft brief", "request_id": "over-limit"}, 429)
	var reserved int
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM ai_requests WHERE user_id=$1`, reader.ID).Scan(&reserved); err != nil || reserved != 3 {
		t.Fatal("daily rejection drained budget", reserved, err)
	}
	t.Setenv("SOCIAL_AI_GATEWAY_URL", "")
	if reader.req("GET", p("/ai/status"), nil, 200)["text"] != false {
		t.Fatal("stale gateway advertised")
	}
}
