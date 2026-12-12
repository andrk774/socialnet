package httpapi

import "testing"

func TestSharedAlbums(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alba"), register(t, ts, "albb"), register(t, ts, "albc")
	id := idOf(a.req("POST", p("/photo-albums"), map[string]any{"title": "Trip"}, 201))
	path := p("/shared-albums/%d", id)
	_, photo := upload(t, ts, b, pngBytes(30, 20))
	mid := photo["id"].(string)
	pic := path + "/photos/" + mid
	member := p("/shared-albums/%d/members/%d", id, b.ID)
	b.req("GET", path, nil, 404)
	a.req("PUT", member, nil, 204)
	b.req("PUT", pic, map[string]any{"caption": "Peak"}, 204)
	a.req("PUT", p("/shared-albums/%d/members/%d", id, c.ID), nil, 204)
	c.req("DELETE", pic, nil, 404)
	c.req("PUT", pic, map[string]any{"caption": "Other"}, 404)
	a.req("PUT", pic, map[string]any{"caption": "Mountain"}, 204)
	got := items(c.req("GET", path, nil, 200))[0].(map[string]any)
	if int64(got["author_id"].(float64)) != b.ID || got["caption"] != "Mountain" {
		t.Fatal(got)
	}
	access := func(want bool) {
		v, e := srv.store.MediaAccess(t.Context(), c.ID, mid)
		if v != want || e != nil {
			t.Fatal(v, e)
		}
	}
	access(true)
	b.req("DELETE", pic, nil, 204)
	access(false)
	b.req("PUT", pic, map[string]any{"caption": "Back"}, 204)
	a.req("DELETE", member, nil, 204)
	access(false)
	b.req("GET", path, nil, 404)
	if len(items(b.req("GET", p("/photos"), nil, 200))) != 1 {
		t.Fatal("original lost")
	}
}
