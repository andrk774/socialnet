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

func TestInterestChannelsAndSolutions(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	owner, reader, guest := register(t, ts, "authorx"), register(t, ts, "readerx"), register(t, ts, "guestx")
	id := idOf(owner.req("POST", p("/communities"), map[string]any{"name": "Readers", "slug": "booksclub", "visibility": "closed"}, 201))
	base := p("/communities/%d", id)
	owner.req("POST", base+"/invitations", map[string]any{"username": "readerx"}, 200)
	reader.req("POST", base+"/invitation", map[string]any{"accept": true}, 200)
	channels := base + "/channels"
	guest.req("GET", channels, nil, 404)
	course := map[string]any{"title": "Книги", "badge": "Читатель"}
	reader.req("POST", channels, course, 403)
	channel := idOf(owner.req("POST", channels, course, 201))
	sub := p("/communities/%d/channels/%d", id, channel)
	reader.req("PUT", sub, map[string]any{"subscribed": true}, 204)
	reader.req("PUT", sub, map[string]any{"subscribed": true}, 204)
	if items(reader.req("GET", channels, nil, 200))[0].(map[string]any)["subscribed"] != true {
		t.Fatal("missing subscription")
	}
	reader.req("POST", channels, course, 403)
	topics := base + "/topics"
	in := map[string]any{"title": "Встреча", "body": "Когда придёт автор?", "channel_id": channel, "tag": "question"}
	tid := idOf(reader.req("POST", topics, in, 201))
	in["tag"] = "announcement"
	reader.req("POST", topics, in, 403)
	topic := p("/communities/%d/topics/%d", id, tid)
	list := items(reader.req("GET", topics+"?channel=mine&tag=unresolved", nil, 200))
	if len(list) != 1 || list[0].(map[string]any)["badge"] != "Читатель" {
		t.Fatal(list)
	}
	other := idOf(owner.req("POST", topics, in, 201))
	wrong := idOf(owner.req("POST", p("/communities/%d/topics/%d/replies", id, other), map[string]any{"body": "Другой ответ"}, 201))
	reader.req("PUT", topic, map[string]any{"solution_id": wrong}, 403)
	answer := idOf(owner.req("POST", topic+"/replies", map[string]any{"body": "В пятницу"}, 201))
	reader.req("PUT", topic, map[string]any{"solution_id": answer}, 204)
	if len(items(reader.req("GET", topics+"?tag=unresolved", nil, 200))) != 0 {
		t.Fatal("solved question")
	}
	solved := items(reader.req("GET", topics+"?tag=solved", nil, 200))
	if len(solved) != 1 || solved[0].(map[string]any)["solution"] != "В пятницу" {
		t.Fatal(solved)
	}
	reader.req("PUT", sub, map[string]any{"subscribed": false}, 204)
	if len(items(reader.req("GET", topics+"?channel=mine", nil, 200))) != 0 {
		t.Fatal("unsubscribe")
	}
	reader.req("DELETE", sub, nil, 403)
	owner.req("DELETE", sub, nil, 204)
	if len(items(owner.req("GET", topics, nil, 200))) != 2 {
		t.Fatal("removed discussions")
	}
}
