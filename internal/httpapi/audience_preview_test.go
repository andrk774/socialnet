package httpapi

import (
	"encoding/json"
	"socialnet/internal/store"
	"strconv"
	"strings"
	"testing"
)

func TestVKPreviewWallCollectionsAndSearch(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bob"), register(t, ts, "carol")
	befriend(t, a, b)
	col := idOf(a.req("POST", p("/collections"), map[string]any{"title": "Saved", "visibility": "public"}, 201))
	hidden := idOf(a.req("POST", p("/collections"), map[string]any{"title": "classified", "visibility": "private"}, 201))
	var public int64
	for _, scope := range []string{"everyone", "friends", "only_me"} {
		id := idOf(a.req("POST", p("/posts"), map[string]any{"text": "samplepreview " + scope, "audience": scope}, 201))
		if scope == "everyone" {
			public = id
		}
		a.req("POST", p("/collections/%d/items", col), map[string]any{"kind": "post", "target": strconv.FormatInt(id, 10)}, 200)
	}
	check := func(role string, n int, visible bool, who *tuser) {
		t.Helper()
		preview := a.req("GET", p("/users/me/preview?as=%s&collection=%d", role, col), nil, 200)
		body, _ := json.Marshal(preview)
		wall, _ := preview["posts"].([]any)
		if len(wall) != n || len(items(preview)) != n || strings.Contains(string(body), "classified") || strings.Contains(string(body), "only_me") || preview["profile"].(map[string]any)["closed"] == visible {
			t.Fatalf("%s preview %s", role, body)
		}
		hits, err := s.store.SearchPosts(t.Context(), who.ID, "samplepreview", 10, false)
		if err != nil || len(hits) != n || len(items(who.req("GET", p("/collections/%d", col), nil, 200))) != n {
			t.Fatalf("%s real access %v %d", role, err, len(hits))
		}
		status := 200
		if n == 0 {
			status = 404
		}
		who.req("GET", p("/posts/%d", public), nil, status)
	}
	check("guest", 1, true, c)
	c.req("POST", p("/users/%d/friend", a.ID), nil, 200)
	check("subscriber", 1, true, c)
	check("friend", 2, true, b)
	a.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "friends"}, 200)
	check("subscriber", 0, false, c)
	check("friend", 2, true, b)
	a.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "only_me"}, 200)
	check("friend", 0, false, b)
	a.req("GET", p("/users/me/preview?as=friend&collection=%d", hidden), nil, 404)
	c.req("GET", p("/users/me/preview?as=friend&collection=%d", col), nil, 404)
	c.req("GET", p("/users/me/preview?as=owner"), nil, 422)
}

func TestVKPreviewVideoChangingAudience(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	befriend(t, a, b)
	const id = "11111111-1111-4111-8111-111111111111"
	err := s.store.CreateVideo(t.Context(), store.NewVideo{ID: id, OwnerID: a.ID, Title: "Preview", SourceSHA: make([]byte, 32), Format: "mp4"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.store.VideoReady(t.Context(), id, 10, 640, 360, []string{"360p"}, "360p"); err != nil {
		t.Fatal(err)
	}
	cid := idOf(a.req("POST", p("/collections"), map[string]any{"title": "Video", "visibility": "public"}, 201))
	a.req("POST", p("/collections/%d/items", cid), map[string]any{"kind": "video", "target": id}, 200)
	pid := idOf(a.req("POST", p("/posts"), map[string]any{"studio_video_guard": true, "text": "Preview", "video_ids": []string{id}, "audience": "friends"}, 201))
	for _, scope := range []string{"friends", "only_me", "everyone"} {
		if scope != "friends" {
			a.req("PATCH", p("/posts/%d", pid), map[string]any{"audience": scope}, 200)
		}
		for _, role := range []string{"guest", "friend"} {
			visible := scope == "everyone" || (scope == "friends" && role == "friend")
			res := a.req("GET", p("/users/me/preview?as=%s&collection=%d", role, cid), nil, 200)
			if (len(items(res)) == 1) != visible {
				t.Fatalf("preview %s %s: %v", scope, role, res)
			}
			if role == "friend" && (len(items(b.req("GET", p("/collections/%d", cid), nil, 200))) == 1) != visible {
				t.Fatal("mismatch", scope)
			}
		}
	}
}
