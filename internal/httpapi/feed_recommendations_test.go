package httpapi

import "testing"

func TestRecommendedFeed(t *testing.T) {
	ts := setup(t, 1000)
	anna, bob, eve := register(t, ts, "anna"), register(t, ts, "bob"), register(t, ts, "eve")
	music := bob.req("POST", p("/posts"), map[string]any{"text": "#музыка концерт"}, 201)["id"].(float64)
	newer := eve.req("POST", p("/posts"), map[string]any{"text": "#спорт новости"}, 201)["id"].(float64)
	private := eve.req("POST", p("/posts"), map[string]any{"text": "#музыка секрет", "audience": "only_me"}, 201)["id"].(float64)
	anna.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"музыка"}}, 200)
	page := anna.req("GET", p("/feed?mode=recommendations&limit=2"), nil, 200)
	list := items(page)
	if len(list) != 2 || list[0].(map[string]any)["id"] != music || page["next_cursor"] != music {
		t.Fatalf("personal order/cursor: %v", page)
	}
	if len(items(anna.req("GET", p("/feed?mode=recommendations&limit=2&before=%d", int64(music)), nil, 200))) != 0 {
		t.Fatal("pagination repeated a ranked row")
	}
	// Negative feedback is idempotent, private to the viewer, and limited to recommendations.
	anna.req("PUT", p("/posts/%d/recommendation-hide", int64(music)), nil, 200)
	anna.req("PUT", p("/posts/%d/recommendation-hide", int64(music)), nil, 200)
	list = items(anna.req("GET", p("/feed?mode=recommendations"), nil, 200))
	if len(list) != 1 || list[0].(map[string]any)["id"] != newer {
		t.Fatal("hidden recommendation returned")
	}
	if len(items(anna.req("GET", p("/feed?mode=interests"), nil, 200))) != 1 {
		t.Fatal("feedback unexpectedly changed interest feed")
	}
	if len(items(eve.req("GET", p("/feed?mode=recommendations"), nil, 200))) != 1 {
		t.Fatal("feedback leaked to another viewer")
	}
	anna.req("PUT", p("/posts/%d/recommendation-hide", int64(private)), nil, 404)
	anna.req("DELETE", p("/posts/%d/recommendation-hide", int64(music)), nil, 200)
	if len(items(anna.req("GET", p("/feed?mode=recommendations"), nil, 200))) != 2 {
		t.Fatal("undo did not restore recommendation")
	}
	anna.req("PUT", p("/feed/preferences"), map[string]any{"hidden_words": []string{"концерт"}}, 200)
	if len(items(anna.req("GET", p("/feed?mode=recommendations"), nil, 200))) != 1 {
		t.Fatal("explicit exclusion ignored")
	}
	// Without selected topics, reactions also personalize the feed.
	anna.req("PUT", p("/feed/preferences"), map[string]any{}, 200)
	anna.req("POST", p("/posts/%d/like", int64(music)), map[string]any{}, 200)
	list = items(anna.req("GET", p("/feed?mode=recommendations"), nil, 200))
	if list[0].(map[string]any)["id"] != music {
		t.Fatal("likes did not personalize order")
	}
	anna.req("POST", p("/posts/%d/view", int64(music)), map[string]any{}, 204)
	list = items(anna.req("GET", p("/feed?mode=recommendations"), nil, 200))
	if list[0].(map[string]any)["id"] != newer {
		t.Fatal("already viewed item was not demoted")
	}
}

func TestRecommendationControls(t *testing.T) {
	ts := setup(t, 1000)
	a, b, c := register(t, ts, "reada"), register(t, ts, "readb"), register(t, ts, "readc")
	first := idOf(b.req("POST", p("/posts"), map[string]any{"text": "#hikes lake"}, 201))
	second := idOf(c.req("POST", p("/posts"), map[string]any{"text": "#books island"}, 201))
	check := func(prefs map[string]any, ids ...int64) {
		t.Helper()
		a.req("PUT", p("/feed/preferences"), prefs, 200)
		posts := items(a.req("GET", p("/feed?mode=recommendations"), nil, 200))
		if len(posts) != len(ids) {
			t.Fatalf("got %d expected %d", len(posts), len(ids))
		}
		for i, id := range ids {
			if idOf(posts[i].(map[string]any)) != id {
				t.Fatal("order")
			}
		}
	}
	check(map[string]any{"topics": []string{"hikes"}}, first, second)
	check(map[string]any{"hidden_topics": []string{"hikes"}}, second)
	check(map[string]any{"hidden_authors": []int64{c.ID}}, first)
	check(map[string]any{"topics": []string{"books"}}, second, first)
}
