package httpapi

import "testing"

func TestFeedDiscovery(t *testing.T) {
	ts := setup(t, 1000)
	viewer, a, b := register(t, ts, "discover_viewer"), register(t, ts, "discover_anna"), register(t, ts, "discover_bob")
	load := func() map[string]any { return viewer.req("GET", p("/feed/discover"), nil, 200) }
	check := func(posts, authors int) {
		t.Helper()
		data := load()
		if len(data["popular"].([]any)) != posts || len(data["authors"].([]any)) != authors {
			t.Fatalf("unexpected discovery: %v", data)
		}
	}
	check(0, 0)
	a.req("POST", p("/posts"), map[string]any{"text": "Личный черновик", "audience": "only_me"}, 201)
	viewer.req("POST", p("/posts"), map[string]any{"text": "Моя запись"}, 201)
	check(0, 0)
	id := idOf(a.req("POST", p("/posts"), map[string]any{"text": "Рассказ #поход"}, 201))
	b.req("POST", p("/posts"), map[string]any{"text": "Концерт #музыка"}, 201)
	viewer.req("POST", p("/posts/%d/like", id), map[string]any{}, 200)
	check(2, 2)
	if idOf(load()["popular"].([]any)[0].(map[string]any)) != id {
		t.Fatal("popular order")
	}
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"музыка"}}, 200)
	if load()["authors"].([]any)[0].(map[string]any)["username"] != b.Username {
		t.Fatal("author order")
	}
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"hidden_topics": []string{"музыка"}}, 200)
	check(1, 1)
	viewer.req("PUT", p("/posts/%d/recommendation-hide", id), nil, 200)
	check(0, 0)
	viewer.req("DELETE", p("/posts/%d/recommendation-hide", id), nil, 200)
	viewer.req("POST", p("/users/%d/friend", a.ID), nil, 200)
	check(1, 0)
	viewer.req("POST", p("/users/%d/block", a.ID), nil, 204)
	check(0, 0)
}
