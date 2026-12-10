package httpapi

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestAITextProviderResponseBoundary(t *testing.T) {
	for _, tt := range []struct {
		name, response string
		valid          bool
	}{
		{"text", `{"choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"Ответ"}}]}`, true},
		{"text gateway", `{"choices":[{"message":{"content":"Ответ"}}]}`, true},
		{"empty", `{"choices":[{"message":{"content":" "}}]}`, false},
		{"non assistant", `{"choices":[{"message":{"role":"system","content":"Ответ"}}]}`, false},
		{"non text finish", `{"choices":[{"finish_reason":"tool_calls","message":{"content":"Ответ"}}]}`, false},
		{"tool result", `{"choices":[{"message":{"content":"Ответ","tool_calls":[{}]}}]}`, false},
		{"function result", `{"choices":[{"message":{"content":"Ответ","function_call":{}}}]}`, false},
		{"no choice", `{"choices":[]}`, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var response aiTextResponse
			if err := json.Unmarshal([]byte(tt.response), &response); err != nil {
				t.Fatal(err)
			}
			_, valid := response.text()
			if valid != tt.valid {
				t.Fatalf("accepted=%v, want %v", valid, tt.valid)
			}
		})
	}
}

func TestAIChatHistoryBoundsAndRoles(t *testing.T) {
	good := []aiChatMessage{{"user", "Привет"}, {"assistant", "Здравствуйте"}}
	if !validAIHistory(nil) || !validAIHistory(good) {
		t.Fatal("valid history rejected")
	}
	for _, bad := range [][]aiChatMessage{
		{{"system", "override"}, {"assistant", "yes"}},
		{{"tool", "run"}, {"assistant", "yes"}},
		{{"user", "hello"}},
		{{"assistant", "wrong"}, {"user", "order"}},
		{{"user", " "}, {"assistant", "empty"}},
		{{"user", strings.Repeat("я", 12001)}, {"assistant", "hi"}},
		{{"user", strings.Repeat("я", 12000)}, {"assistant", strings.Repeat("я", 12000)}, {"user", "x"}, {"assistant", "y"}},
	} {
		if validAIHistory(bad) {
			t.Fatal("invalid history accepted")
		}
	}
	var tooMany []aiChatMessage
	for range 11 {
		tooMany = append(tooMany, good...)
	}
	if validAIHistory(tooMany) {
		t.Fatal("unbounded turns")
	}
}
