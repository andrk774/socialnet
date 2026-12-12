package httpapi

import "testing"

func TestRouteTeam(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "rteamone"), register(t, ts, "rteamtwo"), register(t, ts, "rteamthree")
	_, route := uploadFile(t, ts, a, "/api/v1/routes", "trip.gpx", []byte(hikeGPX()), nil)
	rid := route["id"].(string)
	base := p("/routes/%s/team", rid)
	member := p("/routes/%s/team/members/%d", rid, b.ID)
	b.req("GET", base, nil, 404)
	a.req("PUT", member, map[string]any{"role": "editor"}, 204)
	if len(items(b.req("GET", p("/route-teams"), nil, 200))) != 1 {
		t.Fatal("team list")
	}
	a.req("PUT", p("/routes/%s/team/members/%d", rid, c.ID), map[string]any{"role": "viewer"}, 204)
	_, photo := upload(t, ts, b, pngBytes(30, 20))
	mid := photo["id"].(string)
	in := map[string]any{"body": "Summit", "kind": "report", "photo_id": mid}
	c.req("POST", base, in, 403)
	a.req("POST", base, in, 404)
	id := idOf(b.req("POST", base, in, 201))
	b.req("POST", base, map[string]any{"kind": "proposal", "body": "Camp near lake"}, 201)
	check := func(n int) {
		if len(items(c.req("GET", base, nil, 200))) != n {
			t.Fatal("report visibility")
		}
		ok, err := srv.store.MediaAccess(t.Context(), c.ID, mid)
		if err != nil || ok != (n == 1) {
			t.Fatal("photo visibility")
		}
	}
	check(0)
	decision := p("/routes/%s/team/entries/%d", rid, id)
	b.req("PUT", decision, map[string]any{"state": "approved"}, 403)
	a.req("PUT", decision, map[string]any{"state": "approved"}, 204)
	check(1)
	a.req("PUT", decision, map[string]any{"state": "draft"}, 204)
	check(0)
	a.req("DELETE", member, nil, 204)
	b.req("GET", base, nil, 404)
}
