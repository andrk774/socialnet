package httpapi

import (
	"fmt"
	"testing"

	"socialnet/internal/av"
)

func TestMusicImportReview(t *testing.T) {
	if !av.Available() {
		t.Fatal("requires ffmpeg/ffprobe")
	}
	ts, srv, _ := setupFull(t, 1000)
	srv.uploadLimiter = newIPRateLimiter(100, 100)
	a, b := register(t, ts, "reviewalice"), register(t, ts, "reviewbob")
	verifyEmail(t, srv, a)
	verifyEmail(t, srv, b)
	song := genMedia(t, "same.mp3", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "libmp3lame")
	different := genMedia(t, "different.mp3", "-f", "lavfi", "-i", "sine=frequency=880:duration=2", "-c:a", "libmp3lame")
	add := func(u *tuser, data []byte, title, key string) string {
		t.Helper()
		fields := map[string]string{"title": title, "artist": "Synthetic"}
		if key != "" {
			fields["import_key"] = key
		}
		code, result := uploadFile(t, ts, u, "/api/v1/tracks", "tone.mp3", data, fields)
		if code != 201 {
			t.Fatalf("upload %d %v", code, result)
		}
		return result["id"].(string)
	}
	keep := add(a, song, "Original", "")
	dup := add(a, song, "Duplicate", "vk:9_2")
	third := add(a, song, "Old duplicate", "")
	other := add(a, different, "Different", "")
	foreign := add(b, song, "Foreign", "")
	inspect := func(u *tuser, key, id string) map[string]any {
		t.Helper()
		return u.req("POST", p("/music/imports/inspect"), map[string]any{"items": []any{map[string]string{"key": key, "track_id": id}}}, 200)["items"].([]any)[0].(map[string]any)
	}
	if inspect(a, "vk:9_2", "")["state"] != "imported" || inspect(b, "vk:9_2", dup)["state"] != "new" {
		t.Fatal("receipt ownership")
	}
	if inspect(a, "vk:9_1", keep)["state"] != "imported" {
		t.Fatal("legacy mapping")
	}
	// Inspection creates no receipt and exposes no foreign track details.
	a.req("GET", p("/music/imports/tracks/vk:9_1"), nil, 404)
	if v := inspect(a, "vk:9_9", foreign); v["track"] != nil {
		t.Fatal("foreign metadata leak", v)
	}
	a.req("POST", p("/music/imports/inspect"), map[string]any{"items": []any{map[string]string{"key": "invalid"}}}, 422)
	groups := a.req("GET", p("/music/imports/duplicates"), nil, 200)["groups"].([]any)
	if len(groups) != 1 || len(groups[0].([]any)) != 3 {
		t.Fatal("exact duplicates", groups)
	}
	list := func(u *tuser, title string) int64 {
		return int64(u.req("POST", p("/playlists"), map[string]string{"title": title}, 201)["id"].(float64))
	}
	pa, pb := list(a, "Own"), list(b, "Other owner")
	for _, id := range []string{dup, other, keep, third} {
		a.req("POST", p("/playlists/%d/tracks", pa), map[string]string{"track_id": id}, 204)
	}
	b.req("POST", p("/playlists/%d/tracks", pb), map[string]string{"track_id": dup}, 204)
	assertOrder := func(u *tuser, pid int64, want ...string) {
		t.Helper()
		rows := u.req("GET", p("/playlists/%d", pid), nil, 200)["tracks"].([]any)
		if len(rows) != len(want) {
			t.Fatalf("size: %v want %v", rows, want)
		}
		for i, row := range rows {
			if row.(map[string]any)["id"] != want[i] {
				t.Fatalf("order: %v want %v", rows, want)
			}
		}
	}
	merge := func(u *tuser, k string, ids []string, code int) {
		t.Helper()
		u.req("POST", p("/music/imports/duplicates/merge"), map[string]any{"keep_id": k, "duplicate_ids": ids}, code)
	}
	merge(a, keep, []string{dup, other}, 409)
	assertOrder(a, pa, dup, other, keep, third) // Entire operation rolled back.
	merge(a, keep, []string{foreign}, 404)
	merge(a, keep, []string{dup, dup}, 422)
	merge(b, keep, []string{dup}, 404)
	merge(a, keep, []string{dup, third}, 200)
	merge(a, keep, []string{dup, third}, 200) // Lost-response retry is harmless.
	assertOrder(a, pa, keep, other)
	assertOrder(b, pb, dup)
	if len(a.req("GET", p("/music/imports/duplicates"), nil, 200)["groups"].([]any)) != 0 {
		t.Fatal("duplicates remain")
	}
	for _, v := range []map[string]any{inspect(a, "vk:9_2", ""), inspect(a, "vk:9_3", third)} {
		if v["track"].(map[string]any)["id"] != keep {
			t.Fatal("alias not resolved", v)
		}
	}
	if a.req("GET", p("/music/imports/tracks/vk:9_2"), nil, 200)["id"] != keep {
		t.Fatal("receipt not redirected")
	}
	for _, id := range []string{keep, dup, third} {
		if code, _, data := download(t, ts, a, "/audio/"+id+".mp3"); code != 200 || len(data) == 0 {
			t.Fatalf("original lost %s %d", id, code)
		}
	}
	merge(a, dup, []string{keep}, 409) // Cannot create an alias cycle.
	// Stable playlist identity supports rename and migration of a legacy binding.
	key := func(n int) string { return "vk-playlist:" + fmt.Sprintf("%064d", n) }
	syncList := func(k, title, previous string, pid int64, ids []string, code int) map[string]any {
		return a.req("POST", p("/music/imports/playlists"), map[string]any{"import_key": k, "title": title, "previous_import_key": previous, "playlist_id": pid, "track_ids": ids}, code)
	}
	pl := syncList(key(1), "Same name", "", 0, []string{keep}, 200)
	pid := int64(pl["id"].(float64))
	syncList(key(2), "Same name", "", pid, []string{keep}, 409)
	migrated := syncList(key(2), "Same name", key(1), pid, []string{dup, third, other}, 200)
	if migrated["id"] != pl["id"] {
		t.Fatal("migration duplicated playlist")
	}
	assertOrder(a, pid, keep, other)
	if syncList(key(2), "Renamed", "", 0, []string{other, keep}, 200)["id"] != pl["id"] {
		t.Fatal("rename duplicated playlist")
	}
	if a.req("GET", p("/playlists/%d", pid), nil, 200)["title"] != "Renamed" {
		t.Fatal("rename lost")
	}
	assertOrder(a, pid, other, keep)
	if syncList(key(3), "Renamed", "", 0, []string{keep}, 200)["id"] == pl["id"] {
		t.Fatal("equal names conflated")
	}
}
