package httpapi

import "testing"

func TestWallPins(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "pina"), register(t, ts, "pinb")
	private := idOf(a.req("POST", p("/posts"), map[string]any{"text": "private", "audience": "only_me"}, 201))
	path := p("/users/%d/posts", a.ID)
	in := map[string]any{"post_id": private}
	b.req("PUT", path+"/pin", in, 403)
	a.req("PUT", path+"/pin", in, 204)
	if a.req("GET", path, nil, 200)["pinned_post"] == nil || b.req("GET", path, nil, 200)["pinned_post"] != nil {
		t.Fatal("audience")
	}
	a.req("DELETE", path+"/pin", nil, 204)
	if a.req("GET", path, nil, 200)["pinned_post"] != nil {
		t.Fatal("remove")
	}
	cid := idOf(a.req("POST", p("/communities"), map[string]any{"name": "Pinned", "slug": "pinned"}, 201))
	wall := p("/communities/%d/posts", cid)
	a.req("PUT", wall+"/pin", in, 404)
	post := idOf(a.req("POST", p("/posts"), map[string]any{"text": "public", "community_id": cid}, 201))
	in["post_id"] = post
	b.req("PUT", wall+"/pin", in, 403)
	a.req("PUT", wall+"/pin", in, 204)
	if b.req("GET", wall, nil, 200)["pinned_post"] == nil {
		t.Fatal("not visible")
	}
	a.req("DELETE", p("/posts/%d", post), nil, 204)
	if b.req("GET", wall, nil, 200)["pinned_post"] != nil {
		t.Fatal("deleted")
	}
}
