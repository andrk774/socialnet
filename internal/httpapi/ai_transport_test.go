package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
)

func TestAIProxyScope(t *testing.T) {
	var connects atomic.Int32
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "CONNECT" || r.Host != "api.openai.com:443" {
			t.Errorf("unexpected proxy destination %s %s", r.Method, r.Host)
		}
		connects.Add(1)
		w.WriteHeader(407)
	}))
	defer proxy.Close()
	t.Setenv("AI_OPENAI_PROXY_ENDPOINT", proxy.URL)
	c := aiSettings{BaseURL: "https://api.openai.com/v1", Mode: "direct", APIKey: "fake-test-key"}
	var out any
	if aiRequest(context.Background(), c, "/chat/completions", map[string]string{"model": "test"}, &out) == nil {
		t.Fatal("proxy refusal ignored")
	}
	if connects.Load() != 1 {
		t.Fatal("configured AI proxy was not used")
	}
	for _, endpoint := range []string{"https://example.org/v1", "https://api.openai.com.evil.example/v1", "http://api.openai.com/v1"} {
		c.BaseURL = endpoint
		client, err := aiHTTPClient(c)
		if err != nil || client.Transport.(*http.Transport).Proxy != nil {
			t.Fatal("unrelated destination sent through AI proxy", endpoint, err)
		}
		client.CloseIdleConnections()
	}
	c.BaseURL = "https://api.openai.com/v1"
	t.Setenv("AI_OPENAI_PROXY_ENDPOINT", "file:///tmp/proxy")
	if _, err := aiHTTPClient(c); err == nil {
		t.Fatal("invalid configured proxy silently fell back to direct")
	}
	t.Setenv("AI_OPENAI_PROXY_ENDPOINT", "")
	client, err := aiHTTPClient(c)
	if err != nil || client.Transport.(*http.Transport).Proxy != nil {
		t.Fatal("unconfigured proxy changed direct routing")
	}
	client.CloseIdleConnections()
}
func TestAIProviderErrors(t *testing.T) {
	for _, code := range []string{"unsupported_country_region_territory", "insufficient_quota"} {
		w := httptest.NewRecorder()
		writeAIProviderError(w, &aiProviderError{status: 403, code: code})
		if w.Code != 502 || strings.Contains(w.Body.String(), "AI did not return") {
			t.Fatal(w.Body.String())
		}
	}
}

// Explicit operator-only smoke check. Normal tests never contact a paid provider.
func TestAIConfiguredProxySmoke(t *testing.T) {
	key := os.Getenv("SOCIAL_AI_PROBE_KEY")
	if key == "" {
		t.Skip("no operator probe credentials")
	}
	c := aiSettings{BaseURL: "https://api.openai.com/v1", Mode: "direct", APIKey: key}
	var out struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	err := aiRequest(context.Background(), c, "/chat/completions", map[string]any{"model": os.Getenv("SOCIAL_AI_PROBE_MODEL"), "messages": []map[string]string{{"role": "user", "content": "Reply OK."}}, "max_completion_tokens": 32}, &out)
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Choices) == 0 || strings.TrimSpace(out.Choices[0].Message.Content) == "" {
		t.Fatal("provider returned empty text")
	}
	t.Log("configured AI proxy returned text")
}
