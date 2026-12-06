package httpapi

import (
	"reflect"
	"strings"
	"testing"
)

func TestNormalizeFeedTerms(t *testing.T) {
	got, ok := normalizeFeedTerms([]string{" #Музыка ", "музыка", "", "Тема_1"}, true)
	if !ok || !reflect.DeepEqual(got, []string{"музыка", "тема_1"}) {
		t.Fatalf("%v %v", got, ok)
	}
	for _, bad := range [][]string{{"два слова"}, {strings.Repeat("я", 65)}, make([]string, 101)} {
		if _, ok := normalizeFeedTerms(bad, true); ok {
			t.Fatalf("accepted invalid tags: %v", bad)
		}
	}
	if _, ok := normalizeFeedTerms([]string{"скидка 50%", "a_b"}, false); !ok {
		t.Fatal("literal words rejected")
	}
}

func TestFeedPreferences(t *testing.T) {
	ts := setup(t, 1000)
	anna, bob, eve := register(t, ts, "anna"), register(t, ts, "bob"), register(t, ts, "eve")
	befriend(t, anna, bob)
	bob.req("POST", p("/posts"), map[string]any{"text": "#музыка концерт"}, 201)
	eve.req("POST", p("/posts"), map[string]any{"text": "#музыка альбом"}, 201)
	eve.req("POST", p("/posts"), map[string]any{"text": "#музыка секрет", "audience": "only_me"}, 201)
	anna.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"#Музыка"}}, 200)
	if n := len(items(anna.req("GET", p("/feed?mode=interests"), nil, 200))); n != 2 {
		t.Fatalf("interests/privacy: %d", n)
	}
	if n := len(items(anna.req("GET", p("/feed?mode=friends"), nil, 200))); n != 1 {
		t.Fatalf("friends: %d", n)
	}
	anna.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"музыка"}, "hidden_words": []string{"Концерт"}}, 200)
	if n := len(items(anna.req("GET", p("/feed?mode=interests&limit=1"), nil, 200))); n != 1 {
		t.Fatalf("filter before pagination: %d", n)
	}
	if n := len(items(anna.req("GET", p("/feed?mode=friends"), nil, 200))); n != 0 {
		t.Fatalf("hidden words: %d", n)
	}
	anna.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"музыка"}, "hidden_topics": []string{"музыка"}}, 200)
	if n := len(items(anna.req("GET", p("/feed?mode=interests"), nil, 200))); n != 0 {
		t.Fatalf("hidden topics: %d", n)
	}
	if n := len(bob.req("GET", p("/feed/preferences"), nil, 200)["topics"].([]any)); n != 0 {
		t.Fatal("preferences leaked")
	}
	anna.req("GET", p("/feed?mode=invalid"), nil, 400)
	anna.req("PUT", p("/feed/preferences"), map[string]any{"hidden_authors": []int64{-1}}, 422)
}
