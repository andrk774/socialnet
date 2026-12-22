package httpapi

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"socialnet/internal/store"
)

// Only text generation for opted-in administrators changes route.
// The saved provider, speech and image configuration remain independent.
func mangoText(ctx context.Context, c aiSettings) aiSettings {
	path := os.Getenv("SOCIAL_AI_GATEWAY_KEY_FILE")
	v := viewerFrom(ctx)
	if path == "" || !c.Enabled || v.Role != "admin" || !v.Can("system.manage") {
		return c
	}
	c.managed = true
	c.BaseURL = strings.TrimRight(os.Getenv("SOCIAL_AI_GATEWAY_URL"), "/")
	c.Mode = "gateway"
	c.TextModel = "mango-text"
	c.APIKey = ""
	c.KeySet = false
	c.AllowUsers = false
	// #nosec G304 G703 -- path is configured by the server operator, never taken from the request.
	raw, err := os.ReadFile(path)
	if err == nil && trustedAIGateway(c.BaseURL) && projectKey.MatchString(strings.TrimSpace(string(raw))) {
		c.APIKey = strings.TrimSpace(string(raw))
		c.KeySet = true
	}
	return c
}

var projectKey = regexp.MustCompile(`^[a-zA-Z0-9_-]{32,128}$`)

func mangoSocket(transport *http.Transport) {
	if path := os.Getenv("SOCIAL_AI_GATEWAY_SOCKET"); path != "" {
		transport.DialContext = func(ctx context.Context, _, _ string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(ctx, "unix", path)
		}
	}
}

// The source is chosen from the reauthorized excerpts, never from model-supplied links.
func verifiedCommunityExtract(raw string, sources []store.CommunitySource) string {
	var result struct {
		Answer string `json:"answer"`
	}
	if json.Unmarshal([]byte(raw), &result) != nil {
		return ""
	}
	answer := strings.TrimSpace(result.Answer)
	source := -1
	for i, s := range sources {
		if exactAnswerSpan(s.Text, answer) {
			if source != -1 {
				return ""
			}
			source = i
		}
	}
	if source < 0 {
		return ""
	}
	body, _ := json.Marshal(map[string]any{"answer": answer, "source": source + 1, "quote": sources[source].Text})
	return string(body)
}

// Reject partial words, unsigned fragments of signed amounts, and one half of
// a decimal amount.
func exactAnswerSpan(text, value string) bool {
	if value == "" || utf8.RuneCountInString(value) > 500 || strings.IndexFunc(value, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsNumber(r) }) < 0 {
		return false
	}
	first, _ := utf8.DecodeRuneInString(value)
	last, _ := utf8.DecodeLastRuneInString(value)
	for _, pos := range regexp.MustCompile(regexp.QuoteMeta(value)).FindAllStringIndex(text, -1) {
		before, after := text[:pos[0]], text[pos[1]:]
		l, n := utf8.DecodeLastRuneInString(before)
		r, m := utf8.DecodeRuneInString(after)
		if unicode.IsLetter(l) || unicode.IsNumber(l) || unicode.IsLetter(r) || unicode.IsNumber(r) {
			continue
		}
		prev, _ := utf8.DecodeLastRuneInString(before[:len(before)-n])
		next, _ := utf8.DecodeRuneInString(after[m:])
		if unicode.IsDigit(first) && (l == '+' || l == '-' || l == '−' || ((l == '.' || l == ',') && unicode.IsDigit(prev))) {
			continue
		}
		if unicode.IsDigit(last) && (r == '.' || r == ',') && unicode.IsDigit(next) {
			continue
		}
		return true
	}
	return false
}
