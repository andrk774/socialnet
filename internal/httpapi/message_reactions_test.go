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
	b.req("PUT", path, emoji("💩"), 204)
	gotExtra := a.req("GET", list, nil, 200)["items"].([]any)
	if len(gotExtra) != 1 || gotExtra[0].(map[string]any)["emoji"] != "💩" {
		t.Fatal("additional quick reaction did not replace previous reaction")
	}
	available := a.req("GET", list, nil, 200)["palette"].([]any)
	if len(available) != 72 {
		t.Fatalf("unexpected palette: %v", available)
	}
	seen := map[string]bool{}
	for _, item := range available {
		value := item.(string)
		if value == "" || seen[value] {
			t.Fatal("invalid palette")
		}
		seen[value] = true
		b.req("PUT", path, emoji(value), 204)
	}
	for _, val := range []string{"", "💩🔥", "👍 ", "💥"} {
		b.req("PUT", path, emoji(val), 400)
	}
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

func TestFirstUnreadMessage(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b := register(t, ts, "boundarya"), register(t, ts, "boundaryb")
	send := func() int64 {
		m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "sample"}, 201)
		return int64(m["id"].(float64))
	}
	first, second, third := send(), send(), send()
	check := func(u *tuser, count, anchor int64) int64 {
		t.Helper()
		row := items(u.req("GET", p("/conversations"), nil, 200))[0].(map[string]any)
		if row["first_unread_id"] != float64(anchor) || row["unread"] != float64(count) {
			t.Fatalf("unread=%v first=%v", row["unread"], row["first_unread_id"])
		}
		return int64(row["id"].(float64))
	}
	cid := check(b, 3, first)
	check(a, 0, 0)
	b.req("POST", p("/conversations/%d/read", cid), map[string]any{"up_to": first}, 200)
	check(b, 2, second)
	a.req("DELETE", p("/conversations/%d/messages/%d", cid, second), nil, 200)
	check(b, 1, third)
	b.req("POST", p("/conversations/%d/read", cid), map[string]any{"up_to": third}, 200)
	check(b, 0, 0)
}

func TestMessageReactionSocket(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "socketreacta"), register(t, ts, "socketreactb")
	listener := wsConnect(t, ts, b)
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "sample"}, 201)
	waitEvent(t, listener, "message")
	path := p("/conversations/%d/messages/%d/reaction", int64(m["conversation_id"].(float64)), int64(m["id"].(float64)))
	for _, emoji := range []string{"❤️", "💩", ""} {
		if emoji == "" {
			a.req("DELETE", path, nil, 204)
		} else {
			a.req("PUT", path, map[string]any{"emoji": emoji}, 204)
		}
		event := waitEvent(t, listener, "message_reaction")
		if event["conversation_id"] != m["conversation_id"] || event["message_id"] != m["id"] {
			t.Fatalf("wrong reaction event %v", event)
		}
	}
}
