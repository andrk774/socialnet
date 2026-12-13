package httpapi

import "testing"

func TestPostShareCount(t *testing.T) {
	ts := setup(t, 1000)
	anna, bob, eve := register(t, ts, "shareanna"), register(t, ts, "sharebob"), register(t, ts, "shareeve")
	create := func(audience string) int64 {
		m := anna.req("POST", p("/posts"), map[string]any{"text": "share me", "audience": audience}, 201)
		if m["shares_count"] != float64(0) {
			t.Fatal("new post must have zero shares")
		}
		return int64(m["id"].(float64))
	}
	id := create("everyone")
	url := p("/posts/%d/share", id)
	for i, user := range []*tuser{bob, bob, eve, bob} {
		result := user.req("PUT", url, nil, 200)
		if result["shares_count"] != []float64{1, 1, 2, 2}[i] {
			t.Fatalf("share %d: %v", i, result)
		}
	}
	post := anna.req("GET", p("/posts/%d", id), nil, 200)
	if post["shares_count"] != float64(2) || post["likes_count"] != float64(0) || post["comments_count"] != float64(0) {
		t.Fatal("counters mixed up")
	}
	rows := items(anna.req("GET", p("/users/%d/posts", anna.ID), nil, 200))
	if len(rows) != 1 || rows[0].(map[string]any)["shares_count"] != float64(2) {
		t.Fatal("wall count")
	}
	private := create("only_me")
	bob.req("PUT", p("/posts/%d/share", private), nil, 404)
	if anna.req("GET", p("/posts/%d", private), nil, 200)["shares_count"] != float64(0) {
		t.Fatal("private post was counted")
	}
	anna.req("DELETE", p("/posts/%d", id), nil, 204)
	eve.req("PUT", url, nil, 404)
}
