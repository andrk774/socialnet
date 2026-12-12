package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestRAGGeneration(t *testing.T) {
	_, admin, user, _, _ := setupWallet(t)
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		if !strings.Contains(string(b), "exact supporting") || !strings.Contains(string(b), "Northcamp") {
			t.Error("missing source or citation instructions")
		}
		quote := "Northcamp at dawn"
		if calls.Add(1) > 1 {
			quote = "invented"
		}
		raw, _ := json.Marshal(map[string]any{"source": 1, "answer": "dawn", "quote": quote})
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": string(raw)}}}, "usage": map[string]int{"prompt_tokens": 100, "completion_tokens": 20}})
	}))
	defer upstream.Close()
	t.Setenv("SOCIAL_AI_GATEWAY_URL", upstream.URL+"/v1")
	cfg := map[string]any{"mode": "gateway", "provider": "yandex", "base_url": upstream.URL + "/v1", "text_model": "test", "api_key": "fixture", "allow_users": true, "monthly_microusd": 5000, "request_microusd": 100, "rag_input_usd_million": 2, "rag_output_usd_million": 5}
	admin.req("PUT", p("/admin/ai"), cfg, 204)
	cid := idOf(admin.req("POST", p("/communities"), map[string]any{"name": "Morning", "slug": "morning"}, 201))
	admin.req("POST", p("/communities/%d/sections/wiki", cid), map[string]any{"title": "Rules", "body": "Northcamp at dawn"}, 200)
	path := p("/communities/%d/answers", cid)
	req := map[string]any{"query": "Northcamp", "ai": true}
	first := user.req("POST", path, req, 200)
	metrics := first["metrics"].(map[string]any)
	if first["answer"] != "dawn" || metrics["quote_verified"] != true || metrics["estimated_usd"] != 0.0003 {
		t.Fatal(first)
	}
	if second := user.req("POST", path, req, 200); second["answer"] != "" {
		t.Fatal("unverified answer")
	}
	cfg["rag_local"] = true
	admin.req("PUT", p("/admin/ai"), cfg, 204)
	user.req("POST", path, req, 403)
	if calls.Load() != 2 {
		t.Fatal("unexpected disclosure")
	}
}

func TestClosedCommunityRAG(t *testing.T) {
	ts := setup(t, 1000)
	owner, guest := register(t, ts, "privacyowner"), register(t, ts, "privateguest")
	cid := idOf(owner.req("POST", p("/communities"), map[string]any{"name": "Alpine Team", "slug": "privatealpine", "visibility": "closed"}, 201))
	owner.req("POST", p("/communities/%d/sections/wiki", cid), map[string]any{"title": "Запись", "body": "Лагерь у маяка"}, 200)
	path := p("/communities/%d/answers", cid)
	request := map[string]any{"query": "Где переночевать"}
	if len(owner.req("POST", path, request, 200)["sources"].([]any)) != 1 {
		t.Fatal("owner cannot search")
	}
	guest.req("POST", path, request, 404)
}
