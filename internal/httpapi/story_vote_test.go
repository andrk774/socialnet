package httpapi

import "testing"

func TestStorySoundAndBallots(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	author, friend, outsider := register(t, ts, "hostess"), register(t, ts, "voter"), register(t, ts, "third")
	befriend(t, author, friend)
	author.req("PUT", p("/stories/preferences"), map[string]any{"audience": "friends"}, 200)
	_, photo := upload(t, ts, author, pngBytes(30, 50))
	var song string
	pool := s.store.Pool()
	if err := pool.QueryRow(t.Context(), `INSERT INTO tracks(uploader_id,title,artist,duration_sec,size_bytes,source_sha256) VALUES($1,'Track','Artist',120,100,'\x00') RETURNING id::text`, author.ID).Scan(&song); err != nil {
		t.Fatal(err)
	}
	payload := map[string]any{"photo_id": photo["id"], "caption": "Куда?", "options": []string{"Север", "север"}, "music_id": song}
	author.req("POST", p("/stories"), payload, 422)
	payload["options"] = []string{"Север", "Юг"}
	id := idOf(author.req("POST", p("/stories"), payload, 201))
	story := func(user *tuser) map[string]any {
		groups := items(user.req("GET", p("/users/%d/stories", author.ID), nil, 200))
		return groups[0].(map[string]any)["stories"].([]any)[0].(map[string]any)
	}
	if story(friend)["music"].(map[string]any)["id"] != song {
		t.Fatal("missing song")
	}
	vote := func(user *tuser, n, status int) map[string]any {
		return user.req("PUT", p("/stories/%d/vote", id), map[string]int{"choice": n}, status)
	}
	vote(author, 1, 404)
	vote(outsider, 1, 404)
	vote(friend, 3, 404)
	vote(friend, 1, 200)
	vote(friend, 1, 200)
	vote(friend, 2, 200)
	counts := story(author)["tallies"].([]any)
	if counts[0] != float64(0) || counts[1] != float64(1) || story(friend)["choice"] != float64(2) || story(author)["choice"] != nil {
		t.Fatal("incorrect poll totals or exposed choice")
	}
	if _, err := pool.Exec(t.Context(), "UPDATE tracks SET removed_at=now() WHERE id=$1", song); err != nil {
		t.Fatal(err)
	}
	if story(friend)["music"] != nil {
		t.Fatal("removed song displayed")
	}
	author.req("POST", p("/stories"), payload, 422)
	author.req("DELETE", p("/stories/%d", id), nil, 204)
	vote(friend, 1, 404)
}
