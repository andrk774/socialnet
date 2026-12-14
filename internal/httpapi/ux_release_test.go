package httpapi

import (
	"fmt"
	"strings"
	"testing"
)

func TestUXCommunicationLimits(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	admin, a, b, c := register(t, ts, "limitadmin"), register(t, ts, "limita"), register(t, ts, "limitb"), register(t, ts, "limitc")
	if err := setTestRole(t, s, admin.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	path := p("/admin/communication-limits")
	a.req("GET", path, nil, 403)
	a.req("PUT", path, communicationLimits{16, 16, 16, 100}, 403)
	admin.req("PUT", path, communicationLimits{1, 16, 16, 100}, 422)
	admin.req("PUT", path, communicationLimits{16, 129, 16, 100}, 422)
	admin.req("PUT", path, communicationLimits{16, 16, 0, 100}, 422)
	admin.req("PUT", path, communicationLimits{16, 16, 16, -1}, 422)
	admin.req("PUT", path, communicationLimits{16, 16, 16, 100001}, 422)
	admin.req("PUT", path, communicationLimits{16, 32, 24, 100}, 200)
	if got := admin.req("GET", path, nil, 200); got["call_speakers"] != float64(16) || got["call_viewers"] != float64(32) {
		t.Fatal(got)
	}
	conv, err := s.store.CreateGroup(t.Context(), a.ID, "Capacity", []int64{b.ID, c.ID})
	if err != nil {
		t.Fatal(err)
	}
	made := a.req("POST", p("/call-rooms"), map[string]any{"conversation_id": conv, "title": "Capacity"}, 201)
	room := p("/call-rooms/" + made["id"].(string))
	if got := a.req("GET", room, nil, 200); got["max_speakers"] != float64(16) || got["max_viewers"] != float64(32) {
		t.Fatal(got)
	}
	admin.req("PUT", path, communicationLimits{2, 1, 1, 1}, 200)
	for i, u := range []*tuser{a, b} {
		u.req("POST", room+"/action", map[string]any{"action": "join", "client": fmt.Sprintf("00000000-0000-4000-8000-%012d", i+1)}, 200)
	}
	c.req("POST", room+"/action", map[string]any{"action": "join", "client": "00000000-0000-4000-8000-000000000003"}, 422)
	admin.req("PUT", path, communicationLimits{3, 1, 1, 1}, 200)
	c.req("POST", room+"/action", map[string]any{"action": "join", "client": "00000000-0000-4000-8000-000000000003"}, 200)
	admin.req("PUT", path, communicationLimits{2, 1, 1, 1}, 200)
	c.req("POST", room+"/action", map[string]any{"action": "heartbeat", "client": "00000000-0000-4000-8000-000000000003"}, 200)
	for _, external := range []string{"", "https://www.youtube.com/watch?v=abcdefghijk"} {
		stream := a.req("POST", p("/live"), map[string]any{"title": "Capacity", "external_url": external}, 201)
		sid := stream["id"].(float64)
		ep := p("/live/%.0f/action", sid)
		a.req("POST", ep, map[string]any{"action": "start"}, 200)
		b.req("POST", ep, map[string]any{"action": "join"}, 200)
		c.req("POST", ep, map[string]any{"action": "join"}, 409)
		b.req("POST", ep, map[string]any{"action": "join"}, 200)
		admin.req("PUT", path, communicationLimits{2, 1, 2, 0}, 200)
		c.req("POST", ep, map[string]any{"action": "join"}, 200)
		admin.req("PUT", path, communicationLimits{2, 1, 1, 1}, 200)
		b.req("POST", ep, map[string]any{"action": "join"}, 200)
	}
}
func TestUXFriendsPrivateListsAndSuggestions(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "friendsa"), register(t, ts, "friendsb"), register(t, ts, "friendsc")
	befriend(t, a, b)
	befriend(t, b, c)
	category := p("/friends/%d/categories", b.ID)
	a.req("PUT", category, map[string]any{"categories": []string{"close", "close", "family"}}, 200)
	if got := items(b.req("GET", p("/friends/categories"), nil, 200)); len(got) != 0 {
		t.Fatal("private labels leaked", got)
	}
	c.req("PUT", p("/friends/%d/categories", a.ID), map[string]any{"categories": []string{"close"}}, 403)
	a.req("PUT", category, map[string]any{"categories": []string{"invalid"}}, 422)
	if got := items(a.req("GET", p("/friends/suggestions"), nil, 200)); len(got) != 1 || got[0].(map[string]any)["id"] != float64(c.ID) {
		t.Fatal(got)
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE users SET friends_visibility='only_me' WHERE id=$1`, b.ID); err != nil {
		t.Fatal(err)
	}
	if got := items(a.req("GET", p("/friends/suggestions"), nil, 200)); len(got) != 0 {
		t.Fatal("private graph leaked", got)
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE users SET friends_visibility='everyone' WHERE id=$1`, b.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.store.Block(t.Context(), a.ID, c.ID); err != nil {
		t.Fatal(err)
	}
	if got := items(a.req("GET", p("/friends/suggestions"), nil, 200)); len(got) != 0 {
		t.Fatal("blocked recommendation", got)
	}
	a.req("DELETE", p("/users/%d/friend", b.ID), nil, 200)
	if got := items(a.req("GET", p("/friends/categories"), nil, 200)); len(got) != 0 {
		t.Fatal("stale categories", got)
	}
}
func TestUXTrackLyricsOwnership(t *testing.T) {
	needFFmpeg(t)
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "lyricsa"), register(t, ts, "lyricsb")
	audio := genMedia(t, "song.mp3", "-f", "lavfi", "-i", "sine=frequency=440:duration=1")
	code, body := uploadFile(t, ts, a, p("/tracks"), "song.mp3", audio, map[string]string{"title": "Test", "artist": "Test"})
	if code != 201 {
		t.Fatal(code, body)
	}
	id := body["id"].(string)
	path := p("/tracks/" + id + "/lyrics")
	if got := b.req("GET", path, nil, 200); got["text"] != "" || got["can_edit"] != false {
		t.Fatal(got)
	}
	b.req("PUT", path, map[string]string{"text": "overwrite"}, 403)
	a.req("PUT", path, map[string]string{"text": strings.Repeat("a", 20001)}, 422)
	a.req("PUT", path, map[string]string{"text": "one\x00two"}, 422)
	timed := "[00:00.20]Example\n[00:00.95]Next"
	for _, got := range []map[string]any{
		a.req("PUT", path, map[string]string{"text": timed}, 200),
		b.req("GET", path, nil, 200),
	} {
		cues, ok := got["cues"].([]any)
		if !ok || len(cues) != 2 || cues[0].(map[string]any)["ms"] != float64(200) || got["text"] != timed {
			t.Fatal(got)
		}
	}
	text := "Original test line\n<script>test only</script>"
	a.req("PUT", path, map[string]string{"text": text}, 200)
	if got := b.req("GET", path, nil, 200); got["text"] != text || got["cues"] != nil {
		t.Fatal(got)
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE tracks SET removed_at=now() WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	b.req("GET", path, nil, 404)
}
