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
	for _, kind := range []string{"clips", "all"} {
		result := viewer.req("GET", p("/search?q=clip&type=%s", kind), nil, 200)
		key := "items"
		if kind == "all" {
			key = "clips"
		}
		hits := result[key].([]any)
		if len(hits) != 2 {
			t.Fatalf("search %s: %d clips", kind, len(hits))
		}
		for _, row := range hits {
			videos := row.(map[string]any)["videos"].([]any)
			if len(videos) != 1 || videos[0].(map[string]any)["id"] != short {
				t.Fatal("non-clip or private result")
			}
		}
	}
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
	checkFriends := func(want int) {
		t.Helper()
		if got := len(items(viewer.req("GET", p("/clips?mode=friends"), nil, 200))); got != want {
			t.Fatalf("friends feed contains %d clips, want %d", got, want)
		}
	}
	checkFriends(0)
	for i, pair := range [][2]int64{{viewer.ID, author.ID}, {author.ID, viewer.ID}} {
		if _, err := s.store.Pool().Exec(t.Context(), "INSERT INTO follows(follower_id,followee_id) VALUES($1,$2)", pair[0], pair[1]); err != nil {
			t.Fatal(err)
		}
		checkFriends(i * 2) // mutual follows only, including neither private post nor private media
	}
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"hidden_authors": []int64{author.ID}}, 200)
	if len(items(viewer.req("GET", p("/clips"), nil, 200))) != 0 {
		t.Fatal("hidden author included")
	}
	checkFriends(0)
	viewer.req("PUT", p("/feed/preferences"), map[string]any{}, 200)
	author.req("DELETE", p("/posts/%d", second), nil, 204)
	if len(items(viewer.req("GET", p("/clips"), nil, 200))) != 1 {
		t.Fatal("deleted clip included")
	}
}

// A seek or a percentage without actual samples must not count as a complete view.
func TestClipWatchRanking(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "clip_alpha"), register(t, ts, "clip_beta")
	viewer, guest := register(t, ts, "clip_viewer"), register(t, ts, "clip_guest")
	publish := func(owner int64) string {
		var id string
		if err := s.store.Pool().QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience,mp4)
        VALUES($1,'clip','ready',12,'\x00','everyone','360p') RETURNING id::text`, owner).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	old := idOf(a.req("POST", p("/posts"), map[string]any{"video_ids": []string{publish(a.ID)}}, 201))
	second := idOf(a.req("POST", p("/posts"), map[string]any{"video_ids": []string{publish(a.ID)}}, 201))
	seed := publish(b.ID)
	first := idOf(b.req("POST", p("/posts"), map[string]any{"video_ids": []string{seed}}, 201))
	const url = "/clips?rank=watch&mode=all&limit=2"
	check := func(want int64) {
		page := viewer.req("GET", p(url), nil, 200)
		if idOf(items(page)[0].(map[string]any)) != want || int64(page["next_cursor"].(float64)) != second {
			t.Fatal("wrong order or unstable cursor")
		}
	}
	check(first)
	viewer.req("PUT", p("/videos/%s/progress", seed), map[string]any{"position": 11, "watched": 0}, 200)
	check(first)
	progress := func(seconds []int) {
		viewer.req("POST", p("/studio"), map[string]any{"action": "progress", "post_id": first, "video_id": seed, "percent": 95, "played_seconds": seconds}, 204)
	}
	progress([]int{1, 2})
	check(first)
	progress([]int{1, 2, 3, 4, 5, 6, 7, 8, 9})
	check(second)
	if idOf(items(guest.req("GET", p(url), nil, 200))[0].(map[string]any)) != first {
		t.Fatal("another account learned the viewing history")
	}
	if idOf(items(viewer.req("GET", p(url+"&before=%d", second), nil, 200))[0].(map[string]any)) != old {
		t.Fatal("wrong second page")
	}
	viewer.req("DELETE", p("/video-history"), nil, 204)
	check(first)
}
