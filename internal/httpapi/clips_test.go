package httpapi

import "testing"

func TestClipsVisibilityAndPagination(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	author, viewer := register(t, ts, "author"), register(t, ts, "viewer")
	video := func(seconds int, audience string) string {
		t.Helper()
		var id string
		err := s.store.Pool().QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience,mp4) VALUES($1,'clip','ready',$2,'\x00',$3,'360p') RETURNING id::text`, author.ID, seconds, audience).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	publish := func(ids []string, audience string) int64 {
		return idOf(author.req("POST", p("/posts"), map[string]any{"text": "clip", "video_ids": ids, "audience": audience}, 201))
	}
	short, long := video(30, "everyone"), video(181, "everyone")
	first := publish([]string{short, long}, "everyone")
	second := publish([]string{short}, "everyone")
	publish([]string{video(20, "everyone")}, "only_me")
	publish([]string{video(20, "only_me")}, "everyone")
	publish([]string{long}, "everyone")
	video(30, "everyone") // Unpublished uploads must not be discoverable.
	author.req("POST", p("/posts"), map[string]any{"text": "no video"}, 201)
	page := viewer.req("GET", p("/clips?limit=1"), nil, 200)
	entries := items(page)
	if len(entries) != 1 || idOf(entries[0].(map[string]any)) != second {
		t.Fatalf("first page: %v", page)
	}
	page = viewer.req("GET", p("/clips?limit=1&before=%d", second), nil, 200)
	entries = items(page)
	if len(entries) != 1 || idOf(entries[0].(map[string]any)) != first {
		t.Fatalf("second page: %v", page)
	}
	if len(entries[0].(map[string]any)["videos"].([]any)) != 1 {
		t.Fatal("long video included")
	}
	if len(items(viewer.req("GET", p("/clips?before=%d", first), nil, 200))) != 0 {
		t.Fatal("unexpected extra clips")
	}
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"hidden_authors": []int64{author.ID}}, 200)
	if len(items(viewer.req("GET", p("/clips"), nil, 200))) != 0 {
		t.Fatal("hidden author included")
	}
	viewer.req("PUT", p("/feed/preferences"), map[string]any{}, 200)
	author.req("DELETE", p("/posts/%d", second), nil, 204)
	if len(items(viewer.req("GET", p("/clips"), nil, 200))) != 1 {
		t.Fatal("deleted clip included")
	}
}
