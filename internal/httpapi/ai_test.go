package httpapi

import (
	"strings"
	"testing"
)

func TestAISettings(t *testing.T) {
	s, admin, user, _, _ := setupWallet(t)
	req := map[string]any{"enabled": true, "allow_users": false, "base_url": "https://api.example.com/v1", "text_model": "text-test", "image_model": "", "api_key": "private-ai-test-key"}
	user.req("PUT", p("/admin/ai"), req, 403)
	admin.req("PUT", p("/admin/ai"), req, 204)
	got := admin.req("GET", p("/admin/ai"), nil, 200)
	if got["api_key"] != nil || got["key_set"] != true {
		t.Fatal(got)
	}
	req["api_key"] = ""
	admin.req("PUT", p("/admin/ai"), req, 204)
	c, e := s.loadAI(t.Context())
	if e != nil || c.APIKey != "private-ai-test-key" {
		t.Fatal("key retention", e)
	}
	got = user.req("GET", p("/ai/status"), nil, 200)
	if got["text"] != false {
		t.Fatal(got)
	}
	user.req("POST", p("/ai/generate"), map[string]string{"kind": "text", "prompt": "hello"}, 403)
	user.req("POST", p("/ai/generate"), map[string]string{"kind": "chat", "prompt": "Привет"}, 403)
	req["allow_users"] = true
	admin.req("PUT", p("/admin/ai"), req, 204)
	if got := user.req("GET", p("/ai/status"), nil, 200); got["text"] != true {
		t.Fatal("configured chat hidden")
	}
	if _, err := s.store.Pool().Exec(t.Context(), `INSERT INTO ai_usage VALUES($1,CURRENT_DATE,'text',30)`, user.ID); err != nil {
		t.Fatal(err)
	}
	user.req("POST", p("/ai/generate"), map[string]string{"kind": "chat", "prompt": "Привет"}, 429)
	req["enabled"] = false
	admin.req("PUT", p("/admin/ai"), req, 204)
	admin.req("POST", p("/ai/generate"), map[string]string{"kind": "text", "prompt": "hello"}, 403)
	req["base_url"] = "http://example.com"
	admin.req("PUT", p("/admin/ai"), req, 422)
	var details string
	e = s.store.Pool().QueryRow(t.Context(), `SELECT coalesce(string_agg(details::text,''),'') FROM audit_log`).Scan(&details)
	if e != nil || strings.Contains(details, "private-ai-test-key") {
		t.Fatal("key leak", e)
	}
}

func TestAIStoredKeyBinding(t *testing.T) {
	const base = "https://original.example/v1"
	t.Setenv("SOCIAL_AI_GATEWAY_KEY_FILE", "")
	t.Setenv("SOCIAL_AI_GATEWAY_URL", base)
	s, admin, _, _, _ := setupWallet(t)
	save := func(mode, provider, url, key string, clear bool, status int) {
		t.Helper()
		admin.req("PUT", p("/admin/ai"), map[string]any{
			"mode": mode, "provider": provider, "base_url": url, "text_model": "test",
			"api_key": key, "clear_key": clear,
		}, status)
	}
	check := func(mode, provider, url, key string) {
		t.Helper()
		c, err := s.loadAI(t.Context())
		if err != nil || c.Mode != mode || c.Provider != provider || c.BaseURL != url ||
			c.APIKey != key || c.KeySet != (key != "") {
			t.Fatal("unexpected AI configuration or stored key")
		}
	}
	save("direct", "openai", base, "initial", false, 204)
	save("direct", "openai", base+"/", "", false, 204)
	save("direct", "openai", "https://other.example/v1", "", false, 422)
	save("direct", "openai", base+"/sub", "", false, 422)
	save("direct", "compatible", base, "", false, 422)
	save("gateway", "openai", base, "", false, 422)
	check("direct", "openai", base, "initial")

	// Pausing must not rebind the saved key, even across multiple saves.
	save("off", "openai", base, "", false, 204)
	save("off", "openai", base, "", false, 204)
	save("off", "openai", "https://other.example/v1", "", false, 422)
	save("off", "compatible", base, "", false, 422)
	save("gateway", "openai", base, "", false, 422)
	check("off", "openai", base, "initial")
	save("direct", "openai", base, "", false, 204)
	check("direct", "openai", base, "initial")
	save("gateway", "openai", base, "replacement", false, 204)
	check("gateway", "openai", base, "replacement")
	save("off", "openai", base, "", false, 204)
	save("direct", "openai", base, "", false, 422)
	save("gateway", "openai", base, "", false, 204)
	save("off", "compatible", "https://other.example/v1", "", true, 204)
	check("off", "compatible", "https://other.example/v1", "")
}

func TestAIStoredKeyMissingBinding(t *testing.T) {
	s, admin, _, _, _ := setupWallet(t)
	cfg := map[string]any{
		"mode": "direct", "provider": "openai", "base_url": "https://api.openai.com/v1",
		"text_model": "test", "api_key": "test-secret",
	}
	admin.req("PUT", p("/admin/ai"), cfg, 204)
	delete(cfg, "api_key")
	cfg["mode"] = "off"
	admin.req("PUT", p("/admin/ai"), cfg, 204)
	// Simulate a paused configuration saved before the mode was recorded.
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE ai_settings SET settings=settings-'paused_key_mode'`); err != nil {
		t.Fatal(err)
	}
	cfg["mode"] = "direct"
	admin.req("PUT", p("/admin/ai"), cfg, 422)
	cfg["mode"] = "off"
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE ai_settings SET settings=settings-'base_url'`); err != nil {
		t.Fatal(err)
	}
	admin.req("PUT", p("/admin/ai"), cfg, 422)
	cfg["clear_key"] = true
	admin.req("PUT", p("/admin/ai"), cfg, 204)
	if c, err := s.loadAI(t.Context()); err != nil || c.KeySet || c.APIKey != "" {
		t.Fatal("stored key was not cleared")
	}
}
