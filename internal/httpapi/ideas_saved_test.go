package httpapi

import (
	"strconv"
	"sync"
	"testing"
)

func savedIdeaPhoto(t *testing.T, s *Server, author *tuser, audience string) int64 {
	t.Helper()
	media, err := s.store.CreatePhotoMedia(t.Context(), author.ID, "image/jpeg", 120, 80, 800)
	if err != nil {
		t.Fatal(err)
	}
	return idOf(author.req("POST", p("/posts"), map[string]any{
		"text": "Фотография для подборки", "photo_ids": []string{media}, "audience": audience,
	}, 201))
}

func TestIdeasSavedPrivacy(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	author, viewer := register(t, ts, "ideas_owner"), register(t, ts, "ideas_reader")
	root := p("/feed/ideas/saved")
	check := func(cid int64, want ...int64) {
		t.Helper()
		body := viewer.req("GET", root, nil, 200)
		found, ok := body["post_ids"].([]any)
		if !ok || body["collection_id"] != float64(cid) || len(found) != len(want) {
			t.Fatalf("unexpected saved status %v", body)
		}
		for i, v := range want {
			if found[i] != float64(v) {
				t.Fatalf("unexpected saved post %v", found)
			}
		}
	}
	if status, _ := newClient(t, ts.URL).do("GET", root, "", nil); status != 401 {
		t.Fatalf("anonymous status %d", status)
	}
	public := idOf(viewer.req("POST", p("/collections"), map[string]any{"title": "Идеи", "visibility": "public"}, 201))
	idea := savedIdeaPhoto(t, s, author, "everyone")
	url := p("/feed/ideas/saved/%d", idea)
	private := savedIdeaPhoto(t, s, author, "only_me")
	plain := idOf(author.req("POST", p("/posts"), map[string]any{"text": "Без фотографии"}, 201))
	check(0)
	viewer.req("PUT", root+"/0", nil, 404)
	for _, id := range []int64{private, plain} {
		viewer.req("PUT", p("/feed/ideas/saved/%d", id), nil, 404)
	}
	if removed := viewer.req("DELETE", url, nil, 200); removed["saved"] != false || removed["collection_id"] != float64(0) {
		t.Fatal(removed)
	}
	check(0)
	if n := len(items(viewer.req("GET", p("/collections"), nil, 200))); n != 1 {
		t.Fatalf("unexpected collection count %d", n)
	}
	saved := viewer.req("PUT", url, nil, 200)
	cid := int64(saved["collection_id"].(float64))
	if cid <= 0 || cid == public || saved["saved"] != true {
		t.Fatal(saved)
	}
	check(cid, idea)
	author.req("GET", p("/collections/%d", cid), nil, 404)
	if n := len(items(author.req("GET", p("/collections/%d", public), nil, 200))); n != 0 {
		t.Fatal("wrote to public collection")
	}
	viewer.req("PUT", p("/posts/%d/recommendation-hide", idea), nil, 200)
	check(cid)
	viewer.req("PUT", url, nil, 404)
	viewer.req("DELETE", p("/posts/%d/recommendation-hide", idea), nil, 200)
	check(cid, idea)
	author.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "only_me"}, 200)
	check(cid)
	viewer.req("PUT", url, nil, 404)
	if removed := viewer.req("DELETE", url, nil, 200); removed["saved"] != false || removed["collection_id"] != float64(cid) {
		t.Fatal(removed)
	}
	viewer.req("DELETE", url, nil, 200)
	author.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "everyone"}, 200)
	check(cid)

	// An explicit publication must not be reversed or mutated by a later save.
	viewer.req("PUT", url, nil, 200)
	viewer.req("PATCH", p("/collections/%d", cid), map[string]any{"title": "Идеи", "visibility": "public"}, 200)
	check(0)
	viewer.req("DELETE", url, nil, 200)
	if len(items(author.req("GET", p("/collections/%d", cid), nil, 200))) != 1 {
		t.Fatal("published collection was edited")
	}
	next := viewer.req("PUT", url, nil, 200)
	nextID := int64(next["collection_id"].(float64))
	if nextID == cid || nextID == public || nextID == 0 {
		t.Fatal(next)
	}
	author.req("GET", p("/collections/%d", nextID), nil, 404)
	check(nextID, idea)
	// Manually created namesakes are legal. A later empty collection must not
	// change which private collection is selected or receive a duplicate.
	other := idOf(viewer.req("POST", p("/collections"), map[string]any{"title": "Идеи", "visibility": "private"}, 201))
	if result := viewer.req("PUT", url, nil, 200); result["collection_id"] != float64(nextID) {
		t.Fatal(result)
	}
	if len(items(viewer.req("GET", p("/collections/%d", other), nil, 200))) != 0 {
		t.Fatal("later namesake was edited")
	}
	author.req("POST", p("/users/%d/block", viewer.ID), nil, 204)
	check(nextID)
	viewer.req("PUT", url, nil, 404)
}

func TestIdeasSavedConcurrentAndFull(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	author, viewer := register(t, ts, "idea_artist"), register(t, ts, "idea_collector")
	id := savedIdeaPhoto(t, s, author, "everyone")
	url := p("/feed/ideas/saved/%d", id)
	var wg sync.WaitGroup
	start := make(chan struct{})
	for range 8 {
		wg.Go(func() {
			<-start
			status, v := viewer.do("PUT", url, viewer.Token, nil)
			if status != 200 || v["saved"] != true {
				t.Errorf("concurrent PUT: %d %v", status, v)
			}
		})
	}
	close(start)
	wg.Wait()
	list := items(viewer.req("GET", p("/collections"), nil, 200))
	if len(list) != 1 {
		t.Fatalf("first save created %d collections", len(list))
	}
	c := list[0].(map[string]any)
	if c["title"] != "Идеи" || c["visibility"] != "private" {
		t.Fatal(c)
	}
	cid := idOf(c)
	if n := len(items(viewer.req("GET", p("/collections/%d", cid), nil, 200))); n != 1 {
		t.Fatalf("duplicate references %d", n)
	}
	viewer.req("DELETE", url, nil, 200)
	// An older client could have stored this spelling of the same decimal ID.
	viewer.req("POST", p("/collections/%d/items", cid), map[string]any{"kind": "post", "target": "00" + strconv.FormatInt(id, 10)}, 200)
	if _, err := s.store.Pool().Exec(t.Context(), `INSERT INTO collection_items(collection_id,kind,target)
        SELECT $1,'link','https://example.invalid/'||i FROM generate_series(1,199) AS i`, cid); err != nil {
		t.Fatal(err)
	}
	viewer.req("PUT", url, nil, 200)
	newURL := p("/feed/ideas/saved/%d", savedIdeaPhoto(t, s, author, "everyone"))
	viewer.req("PUT", newURL, nil, 422)
	viewer.req("DELETE", url, nil, 200)
	viewer.req("PUT", newURL, nil, 200)
	viewer.req("PUT", newURL, nil, 200)
	var count int
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM collection_items WHERE collection_id=$1`, cid).Scan(&count); err != nil || count != 200 {
		t.Fatalf("collection count %d, err %v", count, err)
	}
}
