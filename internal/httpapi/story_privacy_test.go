package httpapi

import (
	"net/http"
	"testing"
)

func TestStoryPrivacy(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	author, friend, stranger := register(t, ts, "author"), register(t, ts, "friend"), register(t, ts, "stranger")
	befriend(t, author, friend)
	_, photo := upload(t, ts, author, pngBytes(30, 50))
	story := author.req("POST", p("/stories"), map[string]any{"photo_id": photo["id"]}, 201)
	sid := int64(story["id"].(float64))
	var vid string
	if err := s.store.Pool().QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,source_sha256) VALUES($1,'Privacy fixture','ready',''::bytea) RETURNING id::text`, author.ID).Scan(&vid); err != nil {
		t.Fatal(err)
	}
	author.req("POST", p("/stories"), map[string]any{"video_id": vid}, 201)
	if author.req("GET", p("/stories/preferences"), nil, 200)["audience"] != "everyone" {
		t.Fatal("default")
	}
	author.req("PUT", p("/stories/preferences"), map[string]any{"audience": "invalid"}, 422)
	for _, audience := range []string{"everyone", "friends", "only_me", "everyone"} {
		author.req("PUT", p("/stories/preferences"), map[string]any{"audience": audience}, 200)
		if author.req("GET", p("/stories/preferences"), nil, 200)["audience"] != audience {
			t.Fatal("not persisted")
		}
		for _, u := range []*tuser{author, friend, stranger} {
			allowed := u == author || audience == "everyone" || (u == friend && audience == "friends")
			groups := u.req("GET", p("/users/%d/stories", author.ID), nil, 200)["items"].([]any)
			if (len(groups) > 0) != allowed {
				t.Fatalf("%s user %d: groups", audience, u.ID)
			}
			status := 404
			if allowed {
				status = 204
			}
			u.req("POST", p("/stories/%d/view", sid), nil, status)
			ok, err := s.store.MediaAccess(t.Context(), u.ID, photo["id"].(string))
			if err != nil || ok != allowed {
				t.Fatalf("media access %s: %v %v", audience, ok, err)
			}
			req, _ := http.NewRequest("GET", ts.URL+photo["url"].(string), nil)
			req.Header.Set("Authorization", "Bearer "+u.Token)
			res, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			res.Body.Close()
			if (res.StatusCode == 200) != allowed {
				t.Fatalf("direct photo %s user %d: %d", audience, u.ID, res.StatusCode)
			}
			var videoAllowed bool
			if err := s.store.Pool().QueryRow(t.Context(), `SELECT video_visible_to($1,$2::uuid)`, u.ID, vid).Scan(&videoAllowed); err != nil || videoAllowed != allowed {
				t.Fatalf("video privacy %s user %d: %v %v", audience, u.ID, videoAllowed, err)
			}
		}
		var guest bool
		if err := s.store.Pool().QueryRow(t.Context(), `SELECT video_visible_to(0,$1::uuid)`, vid).Scan(&guest); err != nil || guest != (audience == "everyone") {
			t.Fatalf("guest video privacy: %v %v", guest, err)
		}
	}
	author.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "only_me"}, 200)
	if len(friend.req("GET", p("/users/%d/stories", author.ID), nil, 200)["items"].([]any)) != 0 {
		t.Fatal("story privacy bypasses profile")
	}
}
