package httpapi

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestMessageStars(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	a, b, outsider := register(t, ts, "stara"), register(t, ts, "starb"), register(t, ts, "staroutsider")
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "Remember this"}, 201)
	mid, cid := int64(m["id"].(float64)), int64(m["conversation_id"].(float64))
	path := p("/conversations/%d/messages/%d/important", cid, mid)
	list := p("/conversations/%d/important", cid)
	device1, device2, other := srv.hub.Subscribe(b.ID), srv.hub.Subscribe(b.ID), srv.hub.Subscribe(a.ID)
	defer srv.hub.Unsubscribe(device1)
	defer srv.hub.Unsubscribe(device2)
	defer srv.hub.Unsubscribe(other)
	assertIDs := func(user *tuser, path string, want ...int64) {
		t.Helper()
		data := user.req("GET", path, nil, 200)
		ids := []int64{}
		for _, value := range data["message_ids"].([]any) {
			ids = append(ids, int64(value.(float64)))
		}
		if len(ids) != len(want) || len(ids) > 0 && !reflect.DeepEqual(ids, want) {
			t.Fatalf("stars: %v want %v", ids, want)
		}
	}
	assertIDs(b, list)
	b.req("PUT", path, nil, 204)
	b.req("PUT", path, nil, 204)
	assertIDs(b, list, mid)
	assertIDs(a, list)
	if len(device1.Send) != 2 || len(device2.Send) != 2 || len(other.Send) != 0 {
		t.Fatal("private event must reach only owner's devices")
	}
	var event struct {
		Type string `json:"type"`
		Data struct {
			Conversation int64 `json:"conversation_id"`
			Message      int64 `json:"message_id"`
			Important    bool  `json:"important"`
		} `json:"data"`
	}
	if err := json.Unmarshal(<-device2.Send, &event); err != nil {
		t.Fatal(err)
	}
	if event.Type != "message_star" || event.Data.Conversation != cid || event.Data.Message != mid || !event.Data.Important {
		t.Fatalf("bad event: %+v", event)
	}
	outsider.req("GET", list, nil, 404)
	outsider.req("PUT", path, nil, 404)
	outsider.req("DELETE", path, nil, 404)
	b.req("DELETE", path, nil, 204)
	b.req("DELETE", path, nil, 204)
	assertIDs(b, list)
	b.req("PUT", path, nil, 204)
	a.req("DELETE", p("/conversations/%d/messages/%d", cid, mid), nil, 200)
	assertIDs(b, list)
	b.req("PUT", path, nil, 404)
	b.req("DELETE", path, nil, 204)
	b.req("PUT", p("/conversations/%d/messages/999999999/important", cid), nil, 404)
	b.req("PUT", p("/conversations/%d/messages/0/important", cid), nil, 404)

	chat := a.req("POST", p("/chats"), map[string]any{"title": "Stars group", "member_ids": []int64{b.ID}}, 201)
	group := int64(chat["id"].(float64))
	gm := a.req("POST", p("/conversations/%d/messages", group), map[string]any{"body": "Group note"}, 201)
	gmid := int64(gm["id"].(float64))
	groupPath, groupList := p("/conversations/%d/messages/%d/important", group, gmid), p("/conversations/%d/important", group)
	b.req("PUT", p("/conversations/%d/messages/%d/important", cid, gmid), nil, 404)
	b.req("PUT", groupPath, nil, 204)
	assertIDs(b, groupList, gmid)
	a.req("DELETE", p("/conversations/%d/members/%d", group, b.ID), nil, 204)
	b.req("GET", groupList, nil, 404)
	var count int
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM message_stars WHERE user_id=$1 AND conversation_id=$2`, b.ID, group).Scan(&count); err != nil || count != 0 {
		t.Fatalf("membership removal must clear marks: %d %v", count, err)
	}
}

func TestImportantMessageSearch(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "impa"), register(t, ts, "impb"), register(t, ts, "impc")
	var ids []int64
	for _, sender := range []*tuser{a, c} {
		m := sender.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "Find 100%"}, 201)
		mid, cid := int64(m["id"].(float64)), int64(m["conversation_id"].(float64))
		ids = append(ids, mid)
		b.req("PUT", p("/conversations/%d/messages/%d/important", cid, mid), nil, 204)
	}
	path := p("/messages/important")
	a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "Find 100% unmarked"}, 201)
	if len(a.req("GET", path, nil, 200)["items"].([]any)) != 0 {
		t.Fatal("privacy")
	}
	if len(b.req("GET", path+"?q=FIND", nil, 200)["items"].([]any)) != 2 {
		t.Fatal("filter")
	}
	page := b.req("GET", path+"?limit=1", nil, 200)
	if int64(page["next_cursor"].(float64)) != ids[1] {
		t.Fatal(page)
	}
	rows := b.req("GET", p("/messages/important?before=%d", ids[1]), nil, 200)["items"].([]any)
	if len(rows) != 1 || int64(rows[0].(map[string]any)["id"].(float64)) != ids[0] {
		t.Fatal(rows)
	}
}
