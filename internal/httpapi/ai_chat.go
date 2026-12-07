package httpapi

import (
	"strings"
	"unicode/utf8"
)

type aiChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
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
