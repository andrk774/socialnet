package httpapi

import "testing"

func TestPostDraftIsolationAndConflict(t *testing.T) {
	ts := setup(t, 1000)
	anna, bob := register(t, ts, "anna"), register(t, ts, "bob")
	path := p("/post-drafts/personal")
	anna.req("PUT", path, map[string]any{"revision": 0, "data": map[string]any{"text": "private draft"}}, 200)
	if n := bob.req("GET", path, nil, 200)["revision"].(float64); n != 0 {
		t.Fatal("draft leaked")
	}
	anna.req("PUT", path, map[string]any{"revision": 0, "data": map[string]any{"text": "stale"}}, 409)
	anna.req("PUT", path, map[string]any{"revision": 1, "data": map[string]any{"text": "new"}}, 200)
	if d := anna.req("GET", path, nil, 200); d["data"].(map[string]any)["text"] != "new" || d["revision"].(float64) != 2 {
		t.Fatalf("draft: %v", d)
	}
	anna.req("PUT", path, map[string]any{"revision": 2, "data": []string{"invalid"}}, 422)
	anna.req("PUT", p("/post-drafts/community-1"), map[string]any{"revision": 10, "data": map[string]any{}}, 409)
}
