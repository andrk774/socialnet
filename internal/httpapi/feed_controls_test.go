package httpapi

import "testing"

func TestFeedReducedTopicsAndRecommendationReset(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "topicreader"), register(t, ts, "topicbob"), register(t, ts, "topiceve")
	older := idOf(b.req("POST", p("/posts"), map[string]any{"text": "#lake"}, 201))
	newer := idOf(c.req("POST", p("/posts"), map[string]any{"text": "#travel"}, 201))
	c.req("POST", p("/posts"), map[string]any{"text": "#muted"}, 201)
	feed := func() []any { return items(a.req("GET", p("/feed?mode=recommendations"), nil, 200)) }
	prefs := map[string]any{"reduced_topics": []string{"#Travel", "travel"}, "hidden_topics": []string{"muted"}}
	saved := a.req("PUT", p("/feed/preferences"), prefs, 200)
	if terms := saved["reduced_topics"].([]any); len(terms) != 1 || terms[0] != "travel" {
		t.Fatalf("not normalized: %v", terms)
	}
	a.req("PUT", p("/feed/preferences"), map[string]any{"reduced_topics": []string{"two words"}}, 422)
	delete(prefs, "reduced_topics")
	a.req("PUT", p("/feed/preferences"), prefs, 200)
	if page := feed(); len(page) != 2 || idOf(page[0].(map[string]any)) != older || idOf(page[1].(map[string]any)) != newer {
		t.Fatalf("lower priority must not hide: %v", page)
	}
	a.req("PUT", p("/posts/%d/recommendation-hide", older), nil, 200)
	c.req("PUT", p("/posts/%d/recommendation-hide", older), nil, 200)
	a.req("POST", p("/posts/%d/view", newer), map[string]any{}, 204)
	a.req("POST", p("/feed/recommendations/reset"), map[string]any{}, 400)
	a.req("POST", p("/feed/recommendations/reset"), map[string]any{"confirm": false}, 400)
	if len(feed()) != 1 {
		t.Fatal("reset without confirmation")
	}
	a.req("POST", p("/feed/recommendations/reset"), map[string]any{"confirm": true}, 200)
	if page := feed(); len(page) != 2 || idOf(page[0].(map[string]any)) != newer {
		t.Fatalf("reset did not restore ranking or exclusions: %v", page)
	}
	a.req("POST", p("/posts/%d/view", newer), map[string]any{}, 204)
	a.req("POST", p("/posts/%d/view", newer), map[string]any{}, 204)
	if page := feed(); len(page) != 2 || idOf(page[0].(map[string]any)) != older {
		t.Fatalf("a view after reset did not lower the score: %v", page)
	}
	var n int
	err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM post_views WHERE post_id=$1 AND user_id=$2`, newer, a.ID).Scan(&n)
	if err != nil || n != 1 {
		t.Fatalf("duplicate view in analytics: %d, %v", n, err)
	}
	if len(items(c.req("GET", p("/feed?mode=recommendations"), nil, 200))) != 0 {
		t.Fatal("changed another user's feedback")
	}
}

func TestFeedResetPreservesVisibilityFiltersAndEngagement(t *testing.T) {
	ts := setup(t, 1000)
	reader, author, muted := register(t, ts, "filterreader"), register(t, ts, "filterwriter"), register(t, ts, "mutedwriter")
	postID := idOf(author.req("POST", p("/posts"), map[string]any{"text": "#summer"}, 201))
	reader.req("POST", p("/posts/%d/like", postID), nil, 200)
	reader.req("PUT", p("/bookmarks/post/%d", postID), nil, 204)
	author.req("POST", p("/posts"), map[string]any{"text": "Advertisement #summer"}, 201)
	author.req("POST", p("/posts"), map[string]any{"text": "#private #summer", "audience": "only_me"}, 201)
	author.req("POST", p("/posts"), map[string]any{"text": "#beach #summer"}, 201)
	muted.req("POST", p("/posts"), map[string]any{"text": "#summer"}, 201)
	reader.req("PUT", p("/feed/preferences"), map[string]any{
		"topics": []string{"summer"}, "hidden_topics": []string{"beach"},
		"hidden_authors": []int64{muted.ID}, "hidden_words": []string{"advertisement"},
		"reduced_topics": []string{"spring"},
	}, 200)
	for _, reset := range []bool{false, true} {
		if reset {
			reader.req("POST", p("/feed/recommendations/reset"), map[string]any{"confirm": true}, 200)
			prefs := reader.req("GET", p("/feed/preferences"), nil, 200)
			if len(prefs["topics"].([]any)) != 0 || len(prefs["reduced_topics"].([]any)) != 0 {
				t.Fatalf("prior interests: %v", prefs)
			}
		}
		for _, mode := range []string{"recommendations", "interests"} {
			posts := items(reader.req("GET", p("/feed?mode=%s&limit=1", mode), nil, 200))
			if len(posts) != 1 {
				t.Fatalf("unexpected result: %s after reset=%v: %v", mode, reset, posts)
			}
			row := posts[0].(map[string]any)
			if idOf(row) != postID || row["liked_by_me"] != true || row["bookmarked"] != true {
				t.Fatalf("incorrect visibility or lost interaction: %v", row)
			}
		}
	}
}

func TestFeedResetPersonalIdeas(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	reader, first, second := register(t, ts, "ideasreader"), register(t, ts, "ideasfirst"), register(t, ts, "ideassecond")
	liked := ideaPhoto(t, s, first, "#snow")
	recent := ideaPhoto(t, s, second, "#sun")
	ideaPhoto(t, s, second, "#muted")
	reader.req("PUT", p("/feed/preferences"), map[string]any{"hidden_topics": []string{"muted"}}, 200)
	reader.req("POST", p("/posts/%d/like", liked), nil, 200)
	checkOrder := func(a, b int64) {
		t.Helper()
		got := ideaIDs(reader.req("GET", p("/feed/ideas?mode=personal"), nil, 200))
		if len(got) != 2 || got[0] != a || got[1] != b {
			t.Fatalf("personal ideas: %v, want [%d %d]", got, a, b)
		}
	}
	checkOrder(liked, recent)
	reader.req("POST", p("/feed/recommendations/reset"), map[string]any{"confirm": true}, 200)
	checkOrder(recent, liked)
	reader.req("PUT", p("/feed/preferences"), map[string]any{
		"hidden_topics": []string{"muted"}, "reduced_topics": []string{"sun"},
	}, 200)
	checkOrder(liked, recent)
}
