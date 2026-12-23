package httpapi

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestViewerFeedLearning(t *testing.T) {
	ts := setup(t, 1000)
	viewer, author, other := register(t, ts, "reader"), register(t, ts, "writer"), register(t, ts, "observer")
	publish := func(text string) int64 {
		return idOf(author.req("POST", p("/posts"), map[string]any{"text": text}, 201))
	}
	good, bad := publish("#hiking Alps"), publish("#racing Track")
	viewer.req("POST", p("/posts/%d/like", good), map[string]any{}, 200)
	viewer.req("PUT", p("/posts/%d/recommendation-hide", bad), nil, 200)
	wanted := publish("#hiking Lake")
	dropped := publish("#racing Wheel")
	page := items(viewer.req("GET", p("/feed?mode=recommendations&limit=2"), nil, 200))
	if len(page) != 2 || idOf(page[0].(map[string]any)) != wanted || idOf(page[1].(map[string]any)) != dropped {
		t.Fatal(page)
	}
	check := func(x any, factor string, want bool) {
		t.Helper()
		b, _ := json.Marshal(x)
		if strings.Contains(string(b), factor) != want {
			t.Errorf("unexpected factors for %s %s", factor, b)
		}
	}
	check(page[0], "learned_up", true)
	check(page[1], "learned_down", true)
	check(other.req("GET", p("/feed?mode=recommendations"), nil, 200), "learned_", false)
	viewer.req("DELETE", p("/posts/%d/recommendation-hide", bad), nil, 200)
	check(viewer.req("GET", p("/feed?mode=recommendations"), nil, 200), "learned_", false)
}

func TestPublicSpamReview(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	author, mod := register(t, ts, "writer"), register(t, ts, "moder")
	if err := setTestRole(t, srv, mod.ID, "moderator"); err != nil {
		t.Fatal(err)
	}
	create := func(audience, text string) int64 {
		return idOf(author.req("POST", p("/posts"), map[string]any{"text": text, "audience": audience}, 201))
	}
	list := func() []any { return items(mod.req("GET", p("/mod/reports"), nil, 200)) }
	const message = "Public sales announcement"
	for range 3 {
		create("only_me", message)
	}
	for range 2 {
		create("everyone", message)
	}
	if len(list()) != 0 {
		t.Fatal("private posts or two copies leaked into moderation")
	}
	id := create("everyone", message)
	reports := list()
	if len(reports) != 1 {
		t.Fatal(reports)
	}
	r := reports[0].(map[string]any)
	if r["automatic"] != true || int64(r["target_id"].(float64)) != id {
		t.Fatal(r)
	}
	mod.req("GET", p("/posts/%d", id), nil, 200)
	mod.req("POST", p("/mod/reports/%v/resolve", r["id"]), map[string]any{"action": "dismiss"}, 204)
	mod.req("GET", p("/posts/%d", id), nil, 200)
	for i := 0; i < 6; i++ {
		author.req("POST", p("/posts/%d/comments", id), map[string]any{"text": p("https://example.invalid/%d", i)}, 201)
	}
	reports = list()
	if len(reports) != 1 {
		t.Fatal(reports)
	}
	r = reports[0].(map[string]any)
	if r["automatic"] != true || r["target_type"] != "comment" || !strings.Contains(r["reason"].(string), "ссылками") {
		t.Fatal(r)
	}
	mod.req("POST", p("/mod/reports/%v/resolve", r["id"]), map[string]any{"action": "hide"}, 204)
	if len(list()) != 0 {
		t.Fatal("review did not close")
	}
}

func TestSavedPostLearning(t *testing.T) {
	ts := setup(t, 1000)
	v, w := register(t, ts, "reader"), register(t, ts, "writer")
	add := func(tag string) int64 { return idOf(w.req("POST", p("/posts"), map[string]string{"text": tag}, 201)) }
	keep, hide := add("#ski"), add("#swim")
	v.req("PUT", p("/bookmarks/post/%d", keep), nil, 204)
	v.req("PUT", p("/posts/%d/recommendation-hide", hide), nil, 200)
	add("#ski Alps")
	check := func(want bool) {
		feed, _ := json.Marshal(v.req("GET", p("/feed?mode=recommendations"), nil, 200))
		if strings.Contains(string(feed), "learned_up") != want {
			t.Fatalf("unexpected learned signal, want %v", want)
		}
	}
	check(true)
	v.req("DELETE", p("/bookmarks/post/%d", keep), nil, 204)
	check(false)
}
