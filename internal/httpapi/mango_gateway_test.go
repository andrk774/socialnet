package httpapi

import (
	"crypto/rand"
	"os"
	"strings"
	"testing"

	"socialnet/internal/store"
)

func TestCommunityExtractEvidence(t *testing.T) {
	if exactAnswerSpan("Стоимость −5,35 руб.", "5") || exactAnswerSpan("Стоимость −5,35 руб.", "35") {
		t.Fatal("partial amount")
	}
	sources := []store.CommunitySource{{Text: "Номер заказа 42."}, {Text: "Номер заказа 421."}}
	for _, s := range []string{"заказа", "2", "5", ""} {
		if verifiedCommunityExtract(`{"answer":"`+s+`"}`, sources) != "" {
			t.Fatal("unverified evidence")
		}
	}
	if verifiedCommunityExtract(`{"answer":"42"}`, sources) == "" {
		t.Fatal("lost evidence")
	}
}

func TestMangoSocialPilot(t *testing.T) {
	if os.Getenv("MANGO_GATEWAY_TEST") != "1" {
		t.Skip("disposable local gateway only")
	}
	u := os.Getenv("MANGO_AI_GATEWAY_URL")
	if !strings.HasPrefix(u, "http://127.0.0.1:") {
		t.Fatal("expected local gateway")
	}
	t.Setenv("SOCIAL_AI_GATEWAY_URL", u)
	t.Setenv("SOCIAL_AI_GATEWAY_KEY_FILE", os.Getenv("MANGO_AI_GATEWAY_KEY_FILE"))
	_, admin, user, _, _ := setupWallet(t)
	settings := map[string]any{"mode": "direct", "provider": "openai", "base_url": "https://api.openai.com/v1", "text_model": "direct-only", "api_key": "dummy-not-used", "allow_users": false, "rag_mode": "keyword", "rag_limit": 4, "monthly_microusd": 1000, "request_microusd": 100}
	admin.req("PUT", p("/admin/ai"), settings, 204)
	settings["mode"] = "gateway"
	delete(settings, "api_key")
	settings["clear_key"] = true
	admin.req("PUT", p("/admin/ai"), settings, 204)
	if admin.req("GET", p("/admin/ai"), nil, 200)["key_set"] != false {
		t.Fatal("project key persisted in database")
	}
	if admin.req("GET", p("/ai/status"), nil, 200)["mango_gateway"] != true || user.req("GET", p("/ai/status"), nil, 200)["mango_gateway"] != false {
		t.Fatal("pilot gating")
	}
	body := map[string]string{"kind": "publication", "prompt": "Напиши короткий пост. В пятницу пройдёт встреча клуба.", "request_id": rand.Text()}
	user.req("POST", p("/ai/generate"), body, 403)
	if reply := admin.req("POST", p("/ai/generate"), body, 200); reply["text"] == "" {
		t.Fatal("empty draft")
	}
	admin.req("POST", p("/ai/generate"), body, 429)
	cid := idOf(admin.req("POST", p("/communities"), map[string]any{"name": "Sources", "slug": "sources"}, 201))
	admin.req("POST", p("/posts"), map[string]any{"community_id": cid, "text": "Номер заказа 42."}, 201)
	res := admin.req("POST", p("/communities/%d/answers", cid), map[string]any{"query": "Какой номер заказа?", "ai": true}, 200)
	if !strings.Contains(res["answer"].(string), "42") {
		t.Fatal(res)
	}
}
