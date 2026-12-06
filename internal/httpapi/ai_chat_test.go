package httpapi

import (
	"strings"
	"testing"
)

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
