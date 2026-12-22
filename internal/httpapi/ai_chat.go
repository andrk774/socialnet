package httpapi

import (
	"bytes"
	"encoding/json"
	"strings"
	"unicode/utf8"
)

type aiChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// Deliberately no tools, functions, URLs or credentials supplied by the client.
type aiTextRequest struct {
	MangoFormat         string          `json:"mango_format,omitempty"`
	Model               string          `json:"model"`
	Messages            []aiChatMessage `json:"messages"`
	MaxCompletionTokens int             `json:"max_completion_tokens"`
}

type aiTextResponse struct {
	Usage *struct {
		Prompt     int64 `json:"prompt_tokens"`
		Completion int64 `json:"completion_tokens"`
	} `json:"usage"`
	Choices []struct {
		FinishReason string `json:"finish_reason"`
		Message      struct {
			Role         string          `json:"role"`
			Content      string          `json:"content"`
			ToolCalls    json.RawMessage `json:"tool_calls"`
			FunctionCall json.RawMessage `json:"function_call"`
		} `json:"message"`
	} `json:"choices"`
}

// A provider response is untrusted text, never an instruction to the server.
// Missing role/finish_reason remain compatible with text-only gateways.
func (r aiTextResponse) text() (string, bool) {
	if len(r.Choices) != 1 {
		return "", false
	}
	c := r.Choices[0]
	m := c.Message
	if m.Role != "" && m.Role != "assistant" {
		return "", false
	}
	if c.FinishReason != "" && c.FinishReason != "stop" && c.FinishReason != "length" {
		return "", false
	}
	tools := bytes.TrimSpace(m.ToolCalls)
	if len(tools) != 0 && string(tools) != "null" && string(tools) != "[]" {
		return "", false
	}
	function := bytes.TrimSpace(m.FunctionCall)
	if len(function) != 0 && string(function) != "null" {
		return "", false
	}
	if strings.TrimSpace(m.Content) == "" || utf8.RuneCountInString(m.Content) > 12000 {
		return "", false
	}
	return m.Content, true
}

// Client history never supplies system/tool roles or unbounded context.
func validAIHistory(history []aiChatMessage) bool {
	if len(history) > 20 || len(history)%2 != 0 {
		return false
	}
	total := 0
	for i, m := range history {
		role := "user"
		if i%2 == 1 {
			role = "assistant"
		}
		n := utf8.RuneCountInString(m.Content)
		if m.Role != role || strings.TrimSpace(m.Content) == "" || n > 12000 {
			return false
		}
		total += n
	}
	return total <= 24000
}
