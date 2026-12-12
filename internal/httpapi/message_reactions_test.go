package httpapi

import "testing"

func TestMessageReactions(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "reacta"), register(t, ts, "reactb"), register(t, ts, "reactc")
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "Hello"}, 201)
	mid, cid := int64(m["id"].(float64)), int64(m["conversation_id"].(float64))
	path := p("/conversations/%d/messages/%d/reaction", cid, mid)
	list := p("/conversations/%d/reactions?ids=%d", cid, mid)
	sub, out := srv.hub.Subscribe(a.ID), srv.hub.Subscribe(c.ID)
	defer srv.hub.Unsubscribe(sub)
	defer srv.hub.Unsubscribe(out)
	emoji := func(e string) map[string]any { return map[string]any{"emoji": e} }
	c.req("GET", list, nil, 404)
	c.req("PUT", path, emoji("👍"), 404)
	b.req("PUT", path, emoji("x"), 400)
	b.req("PUT", path, emoji("👍"), 204)
	if len(sub.Send) != 1 || len(out.Send) != 0 {
		t.Fatal("reaction event recipients")
	}
	b.req("PUT", path, emoji("👍"), 204)
	b.req("PUT", path, emoji("🔥"), 204)
	a.req("PUT", path, emoji("🔥"), 204)
	items := func() []any { return a.req("GET", list, nil, 200)["items"].([]any) }
	got := items()
	if len(got) != 2 || got[1].(map[string]any)["emoji"] != "🔥" {
		t.Fatal(got)
	}
	b.req("DELETE", path, nil, 204)
	b.req("DELETE", path, nil, 204)
	if len(items()) != 1 {
		t.Fatal("remove only own reaction")
	}
	a.req("DELETE", p("/conversations/%d/messages/%d", cid, mid), nil, 200)
	b.req("PUT", path, emoji("👍"), 404)
	if len(items()) != 0 {
		t.Fatal("deleted message")
	}
}
