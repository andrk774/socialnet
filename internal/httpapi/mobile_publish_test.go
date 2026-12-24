package httpapi

import "testing"

// Exercise the native composer's request and the two surfaces it refreshes.
func TestMobilePublish(t *testing.T) {
	ts := setup(t, 1000)
	owner, other := register(t, ts, "poster"), register(t, ts, "reader")
	wall := p("/users/%d/posts?limit=20", owner.ID)
	feed := p("/feed?mode=subscriptions&limit=20")
	owner.req("POST", p("/posts"), map[string]any{"text": " \n ", "photo_ids": []string{}, "audience": "everyone"}, 422)
	status, photo := upload(t, ts, owner, pngBytes(48, 32))
	if status != 201 {
		t.Fatalf("photo upload: %d", status)
	}
	for _, tc := range []struct {
		text, audience string
		photos         []string
	}{
		{"Привет 👋", "everyone", []string{}},
		{"Для друзей", "friends", []string{}},
		{"", "only_me", []string{photo["id"].(string)}},
	} {
		post := owner.req("POST", p("/posts"), map[string]any{
			"text": tc.text, "audience": tc.audience, "photo_ids": tc.photos,
		}, 201)
		if post["id"] == nil || post["audience"] != tc.audience || post["text"] != tc.text {
			t.Fatalf("unexpected created post: %v", post)
		}
		for _, path := range []string{wall, feed} {
			rows := items(owner.req("GET", path, nil, 200))
			if len(rows) == 0 || rows[0].(map[string]any)["id"] != post["id"] {
				t.Fatalf("missing latest post on %s: %v", path, rows)
			}
			attachments, _ := rows[0].(map[string]any)["photos"].([]any)
			if len(attachments) != len(tc.photos) {
				t.Fatalf("photo count on %s: %v", path, attachments)
			}
		}
	}
	rows := items(other.req("GET", wall, nil, 200))
	if len(rows) != 1 || rows[0].(map[string]any)["audience"] != "everyone" {
		t.Fatalf("private posts visible on wall: %v", rows)
	}
}
