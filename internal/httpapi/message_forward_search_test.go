package httpapi

import (
	"io"
	"net/http"
	"net/url"
	"testing"
)

func TestMessageForwardAttachments(t *testing.T) {
	needFFmpeg(t)
	ts, _, _ := setupFull(t, 1000)
	a, b, c, d := register(t, ts, "forwarda"), register(t, ts, "forwardb"), register(t, ts, "forwardc"), register(t, ts, "forwardd")
	atts := []any{}
	code, photo := upload(t, ts, a, pngBytes(100, 100))
	if code != 201 {
		t.Fatal(code, photo)
	}
	atts = append(atts, map[string]any{"kind": "photo", "id": photo["id"]})
	fixtures := []struct {
		kind, route, name string
		bytes             []byte
	}{
		{"document", "documents", "notes.txt", []byte("private forward fixture")},
		{"voice", "voice", "note.ogg", genMedia(t, "note.ogg", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-c:a", "libopus")},
		{"video", "video-messages", "note.mp4", genMedia(t, "note.mp4", "-f", "lavfi", "-i", "color=c=blue:s=320x240:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p")},
	}
	for _, f := range fixtures {
		code, item := uploadFile(t, ts, a, "/api/v1/"+f.route, f.name, f.bytes, nil)
		if code != 201 {
			t.Fatal(f.kind, code, item)
		}
		atts = append(atts, map[string]any{"kind": f.kind, "id": item["id"]})
	}
	source := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "all attachments", "attachments": atts}, 201)
	id := int64(source["id"].(float64))
	conv := int64(source["conversation_id"].(float64))
	request := map[string]any{"forward_message_id": id, "client_id": "874a9504-f944-426f-a69d-58b6e730208a"}
	forwarded := b.req("POST", p("/users/%d/messages", c.ID), request, 201)
	if forwarded["body"] != source["body"] || len(forwarded["attachments"].([]any)) != 4 {
		t.Fatal(forwarded)
	}
	dest := int64(forwarded["conversation_id"].(float64))
	replay := b.req("POST", p("/conversations/%d/messages", dest), request, 200)
	if replay["id"] != forwarded["id"] {
		t.Fatal("retry duplicated forward")
	}
	for _, raw := range forwarded["attachments"].([]any) {
		item := raw.(map[string]any)
		for _, tc := range []struct {
			user   *tuser
			status int
		}{{c, 200}, {d, 404}} {
			req, _ := http.NewRequest("GET", ts.URL+item["url"].(string), nil)
			req.Header.Set("Authorization", "Bearer "+tc.user.Token)
			response, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			io.Copy(io.Discard, response.Body)
			response.Body.Close()
			if response.StatusCode != tc.status {
				t.Fatalf("%v: %d want %d", item["kind"], response.StatusCode, tc.status)
			}
		}
	}
	// A guessed id, or adding arbitrary attachment ids, must not grant access.
	d.req("POST", p("/users/%d/messages", c.ID), map[string]any{"forward_message_id": id}, 404)
	b.req("POST", p("/users/%d/messages", c.ID), map[string]any{"attachments": atts}, 422)
	b.req("POST", p("/users/%d/messages", c.ID), map[string]any{"forward_message_id": id, "body": "replacement"}, 422)
	b.req("POST", p("/users/%d/messages", c.ID), map[string]any{"forward_message_id": id, "attachments": atts}, 422)
	a.req("DELETE", p("/conversations/%d/messages/%d", conv, id), nil, 200)
	b.req("POST", p("/users/%d/messages", c.ID), map[string]any{"forward_message_id": id}, 404)
	// Retry still refers to the committed copy even if the original was deleted.
	b.req("POST", p("/conversations/%d/messages", dest), request, 200)
	c.req("POST", p("/users/%d/block", b.ID), nil, 204)
	b.req("POST", p("/users/%d/messages", c.ID), map[string]any{"forward_message_id": int64(forwarded["id"].(float64))}, 403)
}

func TestMessageSearchAndJump(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	// Populate more than one page without exhausting the production send burst.
	// Message rate limiting is covered separately; this test verifies search and ACLs.
	srv.msgLimiter = newIPRateLimiter(1000, 250)
	a, b, c := register(t, ts, "searcha"), register(t, ts, "searchb"), register(t, ts, "searchc")
	old := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "Редкий СИГНАЛ 100%_code"}, 201)
	conv := int64(old["conversation_id"].(float64))
	anchor := int64(old["id"].(float64))
	for i := 0; i < 55; i++ {
		a.req("POST", p("/conversations/%d/messages", conv), map[string]any{"body": "обычный текст"}, 201)
	}
	a.req("POST", p("/users/%d/messages", c.ID), map[string]any{"body": "СИГНАЛ private"}, 201)
	query := url.QueryEscape("сигнал")
	found := items(b.req("GET", p("/messages/search?q=%s", query), nil, 200))
	if len(found) != 1 || found[0].(map[string]any)["id"] != old["id"] {
		t.Fatal("old search or access isolation", found)
	}
	if len(items(a.req("GET", p("/messages/search?q=%s", query), nil, 200))) != 2 {
		t.Fatal("global search")
	}
	c.req("GET", p("/messages/search?q=%s&conversation_id=%d", query, conv), nil, 404)
	around := items(b.req("GET", p("/conversations/%d/messages?around=%d", conv, anchor), nil, 200))
	if len(around) != 25 {
		t.Fatalf("around context: %d", len(around))
	}
	present := false
	for _, m := range around {
		if m.(map[string]any)["id"] == old["id"] {
			present = true
		}
	}
	if !present {
		t.Fatal("anchor absent")
	}
	c.req("GET", p("/conversations/%d/messages?around=%d", conv, anchor), nil, 404)
	wildcard := url.QueryEscape("100%_code")
	if len(items(b.req("GET", p("/messages/search?q=%s", wildcard), nil, 200))) != 1 {
		t.Fatal("literal wildcard search")
	}
	first := b.req("GET", p("/messages/search?q=%s&limit=2", url.QueryEscape("обычный")), nil, 200)
	cursor, ok := first["next_cursor"].(float64)
	if !ok || cursor <= 0 || len(items(first)) != 2 {
		t.Fatal("missing search continuation", first)
	}
	second := b.req("GET", p("/messages/search?q=%s&limit=2&before=%d", url.QueryEscape("обычный"), int64(cursor)), nil, 200)
	if len(items(second)) != 2 {
		t.Fatal("incomplete second search page", second)
	}
	for _, x := range items(first) {
		for _, y := range items(second) {
			if x.(map[string]any)["id"] == y.(map[string]any)["id"] {
				t.Fatal("duplicate search page")
			}
		}
	}
	a.req("DELETE", p("/conversations/%d/messages/%d", conv, anchor), nil, 200)
	if len(items(b.req("GET", p("/messages/search?q=%s", query), nil, 200))) != 0 {
		t.Fatal("deleted message searchable")
	}
	b.req("GET", p("/conversations/%d/messages?around=%d", conv, anchor), nil, 404)
	b.req("GET", p("/messages/search?q=x"), nil, 422)
}
