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

func TestFeedModeMatchesSubscriptions(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	ctx := t.Context()
	viewer, author, partner := register(t, ts, "viewer"), register(t, ts, "author"), register(t, ts, "partner")
	befriend(t, author, partner)
	follow := func(target *tuser) {
		t.Helper()
		if _, err := s.store.Follow(ctx, viewer.ID, target.ID); err != nil {
			t.Fatal(err)
		}
	}
	follow(partner)
	mine := idOf(viewer.req("POST", p("/posts"), map[string]any{"text": "Earlier"}, 201))
	shared := idOf(author.req("POST", p("/posts"), map[string]any{"text": "Joint post"}, 201))
	partner.req("POST", p("/posts"), map[string]any{"text": "Private", "audience": "only_me"}, 201)
	author.req("POST", p("/studio"), map[string]any{"action": "invite", "post_id": shared, "username": partner.Username}, 204)
	check := func(before int64, limit int, want ...int64) {
		t.Helper()
		old, err := s.store.Feed(ctx, viewer.ID, before, limit)
		if err != nil {
			t.Fatal(err)
		}
		page, err := s.store.FeedMode(ctx, viewer.ID, before, limit, "subscriptions")
		if err != nil {
			t.Fatal(err)
		}
		if len(old) != len(want) || len(page) != len(want) {
			t.Fatalf("expected %v, got %d and %d posts", want, len(old), len(page))
		}
		for i, id := range want {
			if old[i].ID != id || page[i].ID != id {
				t.Fatalf("index %d, want %d, got %d and %d", i, id, old[i].ID, page[i].ID)
			}
		}
	}
	const latest = 1<<63 - 1
	check(latest, 5, mine)
	partner.req("POST", p("/studio"), map[string]any{"action": "accept", "post_id": shared}, 204)
	check(latest, 1, shared)
	check(shared, 1, mine)
	follow(author)
	check(latest, 5, shared, mine)
	viewer.req("POST", p("/users/%d/block", author.ID), nil, 204)
	check(latest, 5, mine)
}
