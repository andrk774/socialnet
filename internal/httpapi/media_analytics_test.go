package httpapi

import "testing"

func TestMediaAnalyticsAndSummaryPermissions(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	pool := s.store.Pool()
	var track, video string
	if err := pool.QueryRow(t.Context(), `INSERT INTO tracks(uploader_id,title,artist,duration_sec,size_bytes,source_sha256) VALUES($1,'Track','Artist',120,100,'\x00') RETURNING id::text`, a.ID).Scan(&track); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience) VALUES($1,'Video','ready',120,'\x00','only_me') RETURNING id::text`, a.ID).Scan(&video); err != nil {
		t.Fatal(err)
	}
	b.req("GET", p("/admin/media-analytics?kind=audio"), nil, 403)
	a.req("POST", p("/tracks/%s/listen", track), map[string]any{}, 204)
	a.req("POST", p("/tracks/%s/listen", track), map[string]any{}, 204)
	if m := b.req("GET", p("/music/year"), nil, 200); m["days"] != float64(0) {
		t.Fatal(m)
	}
	a.req("GET", p("/music/year?year=9999"), nil, 422)
	if m := a.req("GET", p("/music/year"), nil, 200); m["tracks"] != float64(1) || m["days"] != float64(1) || len(m["top_tracks"].([]any)) != 1 {
		t.Fatal(m)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO track_listens (track_id,user_id,day) VALUES ($1,$2,'2001-12-31'),($1,$2,'2002-01-01')`, track, a.ID); err != nil {
		t.Fatal(err)
	}
	if m := a.req("GET", p("/music/year?year=2001"), nil, 200); m["days"] != float64(1) || m["top_artists"].([]any)[0].(map[string]any)["artist"] != "Artist" {
		t.Fatal(m)
	}
	b.req("POST", p("/tracks/%s/listen", track), map[string]any{}, 204)
	b.req("POST", p("/videos/%s/summary", video), map[string]any{}, 404)
	a.req("POST", p("/videos/%s/summary", video), map[string]any{}, 403)
	if _, err := pool.Exec(t.Context(), `INSERT INTO video_captions(video_id,content) VALUES($1,$2)`, video, "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello world"); err != nil {
		t.Fatal(err)
	}
	a.req("POST", p("/videos/%s/summary", video), map[string]any{}, 403)
	if err := setTestRole(t, s, a.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	result := items(a.req("GET", p("/admin/media-analytics?kind=audio"), nil, 200))
	if len(result) != 1 {
		t.Fatalf("unexpected tracks: %v", result)
	}
	row := result[0].(map[string]any)
	if row["count"] != float64(4) || row["people"] != float64(2) {
		t.Fatalf("listens must deduplicate: %v", row)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO video_views(video_id,user_id) VALUES($1,$2)`, video, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO video_progress(video_id,user_id,watched_sec) VALUES($1,$2,90)`, video, a.ID); err != nil {
		t.Fatal(err)
	}
	result = items(a.req("GET", p("/admin/media-analytics?kind=video"), nil, 200))
	row = result[0].(map[string]any)
	if row["count"] != float64(1) || row["extra"] != float64(90) {
		t.Fatalf("wrong video metrics: %v", row)
	}
	a.req("GET", p("/admin/media-analytics?kind=other"), nil, 400)
	if _, err := pool.Exec(t.Context(), `UPDATE tracks SET removed_at=now() WHERE id=$1`, track); err != nil {
		t.Fatal(err)
	}
	if len(items(a.req("GET", p("/admin/media-analytics?kind=audio"), nil, 200))) != 0 {
		t.Fatal("removed track in rankings")
	}
}

func TestCaptionText(t *testing.T) {
	got := captionText("WEBVTT\r\n\r\nNOTE hidden\r\nignored\r\n\r\ncue-1\r\n00:00:00.000 --> 00:00:01.000 align:start\r\n<v Speaker>Hello &amp; <b>world</b>\r\n\r\nSTYLE\r\n::cue {color:red}\r\n")
	if got != "Hello & world" {
		t.Fatalf("unexpected transcript %q", got)
	}
	if captionText("WEBVTT\n\nNOTE no speech") != "" {
		t.Fatal("metadata became speech")
	}
}
