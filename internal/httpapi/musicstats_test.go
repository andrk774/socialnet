package httpapi

import (
	"net/url"
	"testing"
	"time"

	"socialnet/internal/store"
)

func TestMusicStatsPeriod(t *testing.T) {
	// It is still December 31 in UTC. Include today in both rolling windows.
	now := time.Date(2025, 1, 1, 1, 30, 0, 0, time.FixedZone("UTC+3", 3*3600))
	for _, tc := range []struct{ query, start, end string }{
		{"", "2024-12-02", "2024-12-31"},
		{"period=90", "2024-10-03", "2024-12-31"},
		{"period=year", "2024-01-01", "2024-12-31"},
		{"period=year&year=2020", "2020-01-01", "2020-12-31"},
		{"period=all", "2000-01-01", "2024-12-31"},
	} {
		q, _ := url.ParseQuery(tc.query)
		w, ok := musicStatsPeriod(q, now)
		if !ok || w.start.Format(time.DateOnly) != tc.start || w.end.Format(time.DateOnly) != tc.end {
			t.Errorf("query %q returned %+v", tc.query, w)
		}
	}
	for _, input := range []string{"year=2020", "period=all&year=2024", "period=", "period=0", "period=30&period=all", "period=year&year=1999", "period=year&year=2025", "period=year&year=bad"} {
		q, _ := url.ParseQuery(input)
		if _, ok := musicStatsPeriod(q, now); ok {
			t.Errorf("accepted invalid query %q", input)
		}
	}
}

func TestMusicStatsPersonalWindows(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "listener"), register(t, ts, "other")
	path := p("/music/stats")
	if status, _ := newClient(t, ts.URL).do("GET", path, "", nil); status != 401 {
		t.Fatalf("unauthenticated stats returned %d", status)
	}
	a.req("GET", path+"?period=year&year=9999", nil, 422)
	ctx, pool := t.Context(), s.store.Pool()
	const first, second = "23ed9bb4-0000-4000-8000-000000000001", "23ed9bb4-0000-4000-8000-000000000002"
	for id, artist := range map[string]string{first: "Band", second: " band "} {
		if err := s.store.CreateTrack(ctx, store.NewTrack{ID: id, UploaderID: b.ID, Title: id, Artist: artist, DurationSec: 42, Size: 100, SourceSHA: []byte(id)}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := pool.Exec(ctx, `INSERT INTO track_listens(track_id,user_id,day) VALUES
		($1,$3,'2020-02-29'),($1,$3,'2020-12-31'),($2,$3,'2020-12-31'),($2,$3,'2021-01-01')`, first, second, a.ID); err != nil {
		t.Fatal(err)
	}
	stats := a.req("GET", path+"?period=year&year=2020", nil, 200)
	if stats["days"] != float64(2) || stats["tracks"] != float64(2) || stats["artists"] != float64(1) ||
		stats["top_tracks"].([]any)[0].(map[string]any)["id"] != first ||
		stats["top_artists"].([]any)[0].(map[string]any)["days"] != float64(2) ||
		len(stats["months"].([]any)) != 2 || stats["months"].([]any)[0].(map[string]any)["month"] != "2020-02" ||
		len(stats["years"].([]any)) != 2 || stats["years"].([]any)[0] != float64(2021) {
		t.Fatal(stats)
	}
	empty := b.req("GET", p("/music/stats?period=all&user_id=%d", a.ID), nil, 200)
	if empty["days"] != float64(0) || len(empty["years"].([]any)) != 0 || len(empty["top_tracks"].([]any)) != 0 {
		t.Fatal(empty)
	}
	a.req("POST", p("/tracks/%s/listen", first), map[string]any{}, 204)
	if recent := a.req("GET", path, nil, 200); recent["days"] != float64(1) || len(recent["months"].([]any)) != 0 {
		t.Fatal(recent)
	}
	a.req("PUT", p("/music/preferences/%s", second), map[string]any{"hidden": true}, 204)
	if _, err := pool.Exec(ctx, "UPDATE tracks SET removed_at=now() WHERE id=$1", first); err != nil {
		t.Fatal(err)
	}
	if got := a.req("GET", path+"?period=all", nil, 200); got["days"] != float64(0) || len(got["years"].([]any)) != 0 {
		t.Fatal(got)
	}
}
