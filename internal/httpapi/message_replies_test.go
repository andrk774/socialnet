package httpapi

import "testing"

func TestMessageReplyPreview(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "replya"), register(t, ts, "replyb"), register(t, ts, "replyc")
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "Original"}, 201)
	mid, cid := int64(m["id"].(float64)), int64(m["conversation_id"].(float64))
	path := p("/conversations/%d/messages", cid)
	req := map[string]any{"body": "Reply", "reply_to_id": mid}
	c.req("POST", p("/users/%d/messages", a.ID), req, 404)
	req["client_id"] = "1c381386-85fc-4213-a79d-f804c4d38181"
	r := b.req("POST", path, req, 201)
	ref := r["reply"].(map[string]any)
	if ref["id"] != m["id"] || ref["snippet"] != "Original" || ref["author_id"] != m["sender_id"] || r["body"] != "Reply" {
		t.Fatal(r)
	}
	b.req("POST", path, req, 200)
	req["reply_to_id"] = r["id"]
	b.req("POST", path, req, 409)
	history := func() map[string]any {
		return b.req("GET", path, nil, 200)["items"].([]any)[0].(map[string]any)["reply"].(map[string]any)
	}
	a.req("PUT", p("/conversations/%d/messages/%d", cid, mid), map[string]any{"body": "Edited"}, 200)
	if history()["snippet"] != "Edited" {
		t.Fatal("stale quote")
	}
	b.req("GET", p("/conversations/%d/messages?around=%d", cid, mid), nil, 200)
	a.req("DELETE", p("/conversations/%d/messages/%d", cid, mid), nil, 200)
	if deleted := history(); deleted["deleted"] != true || len(deleted) != 2 {
		t.Fatal(deleted)
	}
	b.req("POST", path, map[string]any{"body": "Late", "reply_to_id": mid}, 404)
}
