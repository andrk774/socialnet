package httpapi

import (
	"fmt"
	"net/url"
	"testing"
	"time"
)

func TestGeoSearchPrivacyAndPhotoLocations(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	author, viewer := register(t, ts, "geo_author"), register(t, ts, "geo_viewer")
	loc := map[string]any{"lat": 55.75, "lon": 37.61, "name": "  Парк #прогулка  "}
	find := func(u *tuser, kind string) []any {
		return items(u.req("GET", p("/search/geo?lat=55.75&lon=37.61&radius=1000&kind=%s", kind), nil, 200))
	}
	create := func(audience string) int64 {
		return idOf(author.req("POST", p("/posts"), map[string]any{"text": "Прогулка", "audience": audience, "location": loc}, 201))
	}
	public := create("everyone")
	create("only_me")
	create("friends")
	community := idOf(author.req("POST", p("/communities"), map[string]any{"name": "Closed geo", "slug": "geo_closed", "visibility": "closed"}, 201))
	author.req("POST", p("/posts"), map[string]any{"text": "Закрытое место", "community_id": community, "location": loc}, 201)
	if len(find(viewer, "posts")) != 1 || len(find(author, "posts")) != 4 {
		t.Fatal("post audience or closed community leaked")
	}
	viewer.req("PUT", p("/posts/%d/location", public), map[string]any{"location": loc}, 404)
	befriend(t, author, viewer)
	if len(find(viewer, "posts")) != 2 {
		t.Fatal("friends visibility")
	}
	author.req("POST", p("/posts"), map[string]any{"text": "Список", "audience": "list", "audience_ids": []int64{viewer.ID}, "location": loc}, 201)
	if len(find(viewer, "posts")) != 3 {
		t.Fatal("list visibility")
	}
	author.req("POST", p("/users/%d/block", viewer.ID), nil, 204)
	if len(find(viewer, "posts")) != 0 {
		t.Fatal("blocked content leaked")
	}
	author.req("DELETE", p("/users/%d/block", viewer.ID), nil, 204)
	// A photo location is private even when the image is used in a public post.
	_, photo := upload(t, ts, author, pngBytes(30, 20))
	pid := photo["id"].(string)
	author.req("PUT", p("/photos/%s/location", pid), map[string]any{"location": loc}, 204)
	viewer.req("PUT", p("/photos/%s/location", pid), map[string]any{"location": loc}, 404)
	photoPost := idOf(author.req("POST", p("/posts"), map[string]any{"text": "Фото без публичного места", "photo_ids": []string{pid}}, 201))
	if len(find(viewer, "photos")) != 0 || len(find(author, "photos")) != 1 {
		t.Fatal("private photo location leaked")
	}
	author.req("PUT", p("/posts/%d/location", photoPost), map[string]any{"location": loc}, 204)
	hits := find(viewer, "photos")
	if len(hits) != 1 || hits[0].(map[string]any)["location"].(map[string]any)["name"] != "Парк #прогулка" {
		t.Fatal("explicit public photo location missing", hits)
	}
	if len(find(author, "photos")) != 1 {
		t.Fatal("photo result was duplicated")
	}
	for _, update := range []string{"archived=true", "archived=false,is_sticker=true", "is_sticker=false,upload_purpose='message'"} {
		if _, err := s.store.Pool().Exec(t.Context(), `UPDATE media SET `+update+` WHERE id=$1::uuid`, pid); err != nil {
			t.Fatal(err)
		}
		if len(find(viewer, "photos")) != 0 || len(find(author, "photos")) != 0 {
			t.Fatal("archived/sticker/message photo leaked", update)
		}
	}
	author.req("PUT", p("/photos/%s/location", pid), map[string]any{"location": loc}, 404)
	author.req("PUT", p("/posts/%d/location", photoPost), map[string]any{"location": nil}, 204)
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE posts SET hidden_at=now() WHERE id=$1`, public); err != nil {
		t.Fatal(err)
	}
	for _, hit := range find(viewer, "posts") {
		if hit.(map[string]any)["id"] == fmt.Sprint(public) {
			t.Fatal("hidden post leaked")
		}
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE users SET profile_visibility='only_me' WHERE id=$1`, author.ID); err != nil {
		t.Fatal(err)
	}
	if len(find(viewer, "posts")) != 0 {
		t.Fatal("private profile leaked")
	}
}

func TestGeoDatesDistanceValidationAndPaging(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a := register(t, ts, "geo_dates")
	makePost := func(lat, lon float64) int64 {
		return idOf(a.req("POST", p("/posts"), map[string]any{"text": "#поход", "location": map[string]any{"lat": lat, "lon": lon, "name": "Место"}}, 201))
	}
	near, far := makePost(0, -179.999), makePost(0, 179.99)
	// Crossing the date line must use spherical distance rather than longitude subtraction.
	base := "/search/geo?lat=0&lon=179.999&radius=2000&kind=posts"
	hits := items(a.req("GET", p(base+"&sort=distance"), nil, 200))
	if len(hits) != 2 || hits[0].(map[string]any)["id"] != fmt.Sprint(near) {
		t.Fatal("distance/dateline", hits)
	}
	stamp := time.Date(2026, 12, 7, 0, 0, 0, 0, time.UTC)
	for id, when := range map[int64]time.Time{near: stamp, far: stamp.Add(24 * time.Hour)} {
		if _, err := s.store.Pool().Exec(t.Context(), `UPDATE posts SET created_at=$2 WHERE id=$1`, id, when); err != nil {
			t.Fatal(err)
		}
	}
	dates := "&from=" + url.QueryEscape(stamp.Format(time.RFC3339)) + "&until=" + url.QueryEscape(stamp.Add(24*time.Hour).Format(time.RFC3339))
	hits = items(a.req("GET", p("%s", base+dates+"&q="+url.QueryEscape("#ПОХОД")), nil, 200))
	if len(hits) != 1 || hits[0].(map[string]any)["id"] != fmt.Sprint(near) {
		t.Fatal("inclusive start/exclusive end or text filter", hits)
	}
	if len(items(a.req("GET", p(base+"&radius=100"), nil, 200))) != 2 {
		t.Fatal("query fixture")
	}
	if len(items(a.req("GET", p("/search/geo?lat=0&lon=179.999&radius=100"), nil, 200))) != 0 {
		t.Fatal("radius exclusion")
	}
	for _, query := range []string{"lat=NaN&lon=0&radius=1000", "lat=0&lon=Inf&radius=1000", "lat=91&lon=0&radius=1000", "lat=0&lon=-181&radius=1000", "lat=0&lon=0&radius=0", "lat=0&lon=0&radius=100001", "radius=1000", "lat=0&lon=0&radius=1000&kind=secret", "lat=0&lon=0&radius=1000&offset=-1", "lat=0&lon=0&radius=1000&from=bad", "lat=0&lon=0&radius=1000&from=2026-12-08T00:00:00Z&until=2026-12-07T00:00:00Z"} {
		a.req("GET", p("/search/geo?%s", query), nil, 400)
	}
	a.req("POST", p("/posts"), map[string]any{"text": "bad", "location": map[string]any{"lon": 0}}, 400)
	a.req("POST", p("/posts"), map[string]any{"text": "bad", "location": map[string]any{"lat": 91, "lon": 0}}, 422)
	a.req("PUT", p("/posts/%d/location", near), map[string]any{"location": map[string]any{"lon": 0}}, 422)
	a.req("PUT", p("/posts/%d/location", near), map[string]any{"location": nil}, 204)
	// Exercise the real API pagination and stable unique IDs.
	for i := 0; i < 32; i++ {
		makePost(55, 40)
	}
	page1 := a.req("GET", p("/search/geo?lat=55&lon=40&radius=1000"), nil, 200)
	if len(items(page1)) != 30 || page1["next_offset"] != float64(30) {
		t.Fatal("first page", page1)
	}
	page2 := a.req("GET", p("/search/geo?lat=55&lon=40&radius=1000&offset=30"), nil, 200)
	if len(items(page2)) != 2 || page2["next_offset"] != nil {
		t.Fatal("last page", page2)
	}
	seen := map[string]bool{}
	for _, hit := range append(items(page1), items(page2)...) {
		id := hit.(map[string]any)["id"].(string)
		if seen[id] {
			t.Fatal("duplicate page", id)
		}
		seen[id] = true
	}
}
