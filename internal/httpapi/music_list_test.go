package httpapi

import (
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
	for i := 0; i < 2; i++ {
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
