package httpapi

import (
	"crypto/sha256"
	"fmt"
	"socialnet/internal/store"
	"testing"
)

func TestMusicImportList(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	owner, other := register(t, ts, "listowner"), register(t, ts, "listsecond")
	for n, title := range []string{"River", "Sky", "Sky"} {
		if err := s.store.CreateTrack(t.Context(), store.NewTrack{ID: fmt.Sprintf("10000000-0000-4000-8000-%012d", n), UploaderID: other.ID, Title: title, Artist: "Group", DurationSec: 10 + n, Size: 200, SourceSHA: make([]byte, 32)}); err != nil {
			t.Fatal(err)
		}
	}
	prefix := p("/music/imports/")
	preview := map[string]any{"format": "json", "name": "Road trip", "text": `{"tracks":[{"artist":"group","title":"River"},{"artist":"GROUP","title":"river"},{"artist":"Group","title":"Sky"},{"artist":"Group","title":"Missing"}],"artists":["Group"],"albums":[{"artist":"Group","title":"Album"}]}`}
	results := items(owner.req("POST", prefix+"preview", preview, 200))
	var selected []any
	for i, want := range []string{"ready", "duplicate", "choose", "missing", "ready", "ready"} {
		r := results[i].(map[string]any)
		if r["status"] != want {
			t.Fatalf("row %d: %v", i, r)
		}
		row := r["item"].(map[string]any)
		if i == 2 {
			row["track_id"] = r["choices"].([]any)[1].(map[string]any)["id"]
		}
		selected = append(selected, row)
	}
	count := func(want int) {
		t.Helper()
		var n int
		if err := s.store.Pool().QueryRow(t.Context(), "SELECT count(*) FROM playlists WHERE owner_id=$1", owner.ID).Scan(&n); err != nil || n != want {
			t.Fatal("playlist count", n, err)
		}
	}
	count(0)
	apply := map[string]any{"items": selected, "source": "file"}
	apply["request_id"] = "82a8d63b-ffdb-4554-8dae-273dd2625785"
	for _, i := range []int{0, 0, 1} {
		if i == 1 {
			apply["source"] = "other"
			owner.req("POST", prefix+"apply", apply, 409)
			apply["source"] = "file"
			delete(apply, "request_id")
		}
		report := owner.req("POST", prefix+"apply", apply, 200)
		summary := report["counts"].(map[string]any)
		if summary["missing"] != float64(1) || summary["imported"] != float64(4-i*4) || summary["skipped"] != float64(1+i*4) {
			t.Fatal(summary)
		}
		count(1)
	}
	if len(items(other.req("GET", prefix+"favorites", nil, 200))) != 0 {
		t.Fatal("foreign favorites")
	}
	fav := items(owner.req("GET", prefix+"favorites", nil, 200))
	if len(fav) != 2 {
		t.Fatal(fav)
	}
	owner.req("POST", prefix+"favorites/remove", fav[0], 204)
	if len(items(owner.req("GET", prefix+"favorites", nil, 200))) != 1 {
		t.Fatal("remove failed")
	}
	if _, e := s.store.Pool().Exec(t.Context(), "UPDATE tracks SET removed_at=now() WHERE title='River'"); e != nil {
		t.Fatal(e)
	}
	if got := items(other.req("POST", prefix+"apply", apply, 200))[0].(map[string]any)["status"]; got != "missing" {
		t.Fatal(got)
	}
	owner.req("POST", prefix+"preview", map[string]any{"format": "csv", "text": "bad"}, 422)
}

func TestMusicImportFileReceipt(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	srv.uploadLimiter = newIPRateLimiter(100, 100)
	owner := register(t, ts, "fileimport")
	verifyEmail(t, srv, owner)
	song := genMedia(t, "music.mp3", "-f", "lavfi", "-i", "sine=frequency=455:duration=1", "-c:a", "libmp3lame")
	fields := map[string]string{"title": "One", "artist": "A & B", "import_key": "file:auto"}
	code, first := uploadFile(t, ts, owner, p("/tracks"), "music.mp3", song, fields)
	if code != 201 {
		t.Fatalf("upload %d", code)
	}
	digest := sha256.Sum256(song)
	key := fmt.Sprintf("file:%x", importFingerprint(digest[:], fields["title"], fields["artist"]))
	if got := owner.req("GET", p("/music/imports/tracks/")+key, nil, 200); got["id"] != first["id"] {
		t.Fatal("unexpected file receipt")
	}
	// Android repeats the same file:auto form if the first response was lost.
	code, retry := uploadFile(t, ts, owner, p("/tracks"), "retry.mp3", song, fields)
	if code != 200 || retry["id"] != first["id"] {
		t.Fatal("file:auto duplicate after retry", code)
	}
	fields["import_key"] = key
	code, second := uploadFile(t, ts, owner, p("/tracks"), "renamed.mp3", song, fields)
	if code != 200 || second["id"] != first["id"] {
		t.Fatal("duplicate after retry", code)
	}
}

func TestMusicImportAllRecordings(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	viewer := register(t, ts, "manyversions")
	ids := make(map[string]bool)
	// A unique exact match plus 61 other versions that also match a partial
	// text query. Deliberately use different spaces and letter case.
	for i := 0; i < 62; i++ {
		id := fmt.Sprintf("b0000000-0000-4000-8000-%012d", i)
		title := "Night"
		if i > 0 {
			title = "Night  Run"
			ids[id] = true
		}
		if err := s.store.CreateTrack(t.Context(), store.NewTrack{ID: id, UploaderID: viewer.ID, Title: title, Artist: "Test  Group", DurationSec: 60 + i, Size: 200, SourceSHA: make([]byte, 32)}); err != nil {
			t.Fatal(err)
		}
	}
	endpoint := p("/music/imports/preview")
	preview := func(offset int, title string) map[string]any {
		data := map[string]any{"format": "json", "text": fmt.Sprintf(`[{"artist":"test group","title":"%s"}]`, title), "choice_offset": offset}
		return items(viewer.req("POST", endpoint, data, 200))[0].(map[string]any)
	}
	only := preview(0, "Night")
	if only["status"] != "ready" || only["item"].(map[string]any)["track_id"] != "b0000000-0000-4000-8000-000000000000" {
		t.Fatal(only)
	}
	var offset int
	var chosen string
	for {
		r := preview(offset, "Night Run")
		if r["status"] != "choose" || r["item"].(map[string]any)["track_id"] != nil {
			t.Fatal(r)
		}
		page := r["choices"].([]any)
		for _, v := range page {
			chosen = v.(map[string]any)["id"].(string)
			if !ids[chosen] {
				t.Fatal("invalid or repeated version", chosen)
			}
			delete(ids, chosen)
		}
		if r["next_choice_offset"] == nil {
			break
		}
		offset += len(page)
		if offset != int(r["next_choice_offset"].(float64)) || len(page) != 12 {
			t.Fatal("page boundary", r)
		}
	}
	if len(ids) != 0 {
		t.Fatal("missing versions", len(ids))
	}
	req := map[string]any{"source": "file", "items": []map[string]any{{"kind": "track", "artist": "Test Group", "title": "Night Run", "playlist": "Transfer", "track_id": chosen}}}
	for _, status := range []string{"imported", "skipped"} {
		res := items(viewer.req("POST", p("/music/imports/apply"), req, 200))
		if res[0].(map[string]any)["status"] != status {
			t.Fatal(res)
		}
	}
	for _, req := range []map[string]any{
		{"choice_offset": -1, "format": "json", "text": "[]"},
		{"choice_offset": 12, "format": "deezer", "source_id": "123"},
		{"choice_offset": 12, "format": "json", "text": `[{"artist":"A","title":"B"},{"artist":"C","title":"D"}]`},
	} {
		viewer.req("POST", endpoint, req, 422)
	}
}
