package httpapi

import "testing"

func TestCommunityTopics(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "topica"), register(t, ts, "topicb"), register(t, ts, "topicc")
	id := idOf(a.req("POST", p("/communities"), map[string]any{"name": "Topics", "slug": "topics", "visibility": "closed"}, 201))
	base := p("/communities/%d", id)
	a.req("POST", base+"/invitations", map[string]any{"username": "topicb"}, 200)
	b.req("POST", base+"/invitation", map[string]any{"accept": true}, 200)
	path := base + "/topics"
	c.req("GET", path, nil, 404)
	in := map[string]any{"title": "Trip", "body": "Plan"}
	tid := idOf(b.req("POST", path, in, 201))
	a.req("POST", path, in, 201)
	topic := p("/communities/%d/topics/%d", id, tid)
	b.req("PUT", topic, map[string]any{"closed": true}, 403)
	a.req("PUT", topic, map[string]any{"pinned": true}, 204)
	page := a.req("GET", path+"?limit=1", nil, 200)
	if idOf(items(page)[0].(map[string]any)) != tid || page["next_offset"] == nil {
		t.Fatal(page)
	}
	for range 2 {
		b.req("POST", topic+"/replies", map[string]any{"body": "OK"}, 201)
	}
	if len(items(a.req("GET", topic+"/replies?offset=1", nil, 200))) != 1 {
		t.Fatal("pagination")
	}
	a.req("PUT", topic, map[string]any{"closed": true}, 204)
	b.req("POST", topic+"/replies", in, 409)
	c.req("GET", topic+"/replies", nil, 404)
	a.req("PUT", topic, map[string]any{"closed": false}, 204)
	b.req("POST", topic+"/replies", in, 201)
}
