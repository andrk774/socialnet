package httpapi

import (
	"bytes"
	"io"
	"mime"
	"mime/multipart"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestChatDraftIsolationAndFolders(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, e := register(t, ts, "draftowner"), register(t, ts, "draftpeer"), register(t, ts, "draftother")
	first := a.req("POST", p("/users/%d/messages", b.ID), map[string]string{"body": "hello"}, 201)
	id := int64(first["conversation_id"].(float64))
	draft := p("/conversations/%d/draft", id)
	folder := p("/conversations/%d/folder", id)
	owner, peer := s.hub.Subscribe(a.ID), s.hub.Subscribe(b.ID)
	defer s.hub.Unsubscribe(owner)
	defer s.hub.Unsubscribe(peer)
	if d := a.req("GET", draft, nil, 200); d["enabled"] != false || d["body"] != "" || d["revision"] != float64(0) {
		t.Fatal("drafts should be opt-in", d)
	}
	req := map[string]any{"enabled": true, "revision": 0, "body": "private message", "user_id": a.ID}
	e.req("GET", draft, nil, 404)
	e.req("PUT", draft, req, 404)
	b.req("PUT", draft, req, 422)
	if d := a.req("PUT", draft, req, 200); d["revision"] != float64(1) {
		t.Fatal(d)
	}
	if len(peer.Send) != 0 || len(owner.Send) != 1 || bytes.Contains(<-owner.Send, []byte("private message")) {
		t.Fatal("private draft leaked into realtime event")
	}
	if a.req("GET", draft, nil, 200)["body"] != "private message" || b.req("GET", draft, nil, 200)["body"] != "" {
		t.Fatal("wrong owner")
	}
	var sealed []byte
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT draft_enc FROM conversation_state WHERE user_id=$1 AND conversation_id=$2`, a.ID, id).Scan(&sealed); err != nil || len(sealed) == 0 || bytes.Contains(sealed, []byte("private message")) {
		t.Fatal("draft must be sealed", err)
	}
	a.req("PUT", draft, req, 409)
	req["revision"] = 1
	req["body"] = strings.Repeat("Я", 4001)
	a.req("PUT", draft, req, 422)
	work := map[string]string{"folder": "work"}
	e.req("PUT", folder, work, 404)
	a.req("PUT", folder, map[string]string{"folder": "other"}, 422)
	a.req("PUT", folder, work, 204)
	for _, name := range []string{"drafts", "work"} {
		path := p("/conversations?folder=%s", name)
		if len(items(a.req("GET", path, nil, 200))) != 1 || len(items(b.req("GET", path, nil, 200))) != 0 {
			t.Fatal("folder visible to peer", name)
		}
	}
	a.req("PUT", folder, map[string]string{"folder": ""}, 204)
	if len(items(a.req("GET", p("/conversations?folder=work"), nil, 200))) != 0 {
		t.Fatal("failed to remove work label")
	}
	req["body"] = ""
	a.req("PUT", draft, req, 200)
	req["body"] = "late update"
	a.req("PUT", draft, req, 409)
	req["revision"] = 2
	a.req("PUT", draft, req, 200)
	b.req("POST", p("/conversations/%d/messages", id), map[string]any{"ciphertext": []byte("encrypted"), "nonce": []byte("nonce")}, 201)
	if d := a.req("GET", draft, nil, 200); d["enabled"] != false || d["encrypted"] != true || d["body"] != "" {
		t.Fatal("encrypted chat retained draft", d)
	}
	req["revision"] = 4
	a.req("PUT", draft, req, 409)
	a.req("POST", p("/conversations/%d/scheduled-messages", id), map[string]any{"body": "plain", "send_at": time.Now().Add(time.Hour)}, 422)
}

func TestChatChannelAndScheduledPermissions(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "channelowner"), register(t, ts, "channelreader"), register(t, ts, "channelother")
	id := idOf(a.req("POST", p("/chats"), map[string]any{"title": "Channel", "member_ids": []int64{b.ID}}, 201))
	path := p("/conversations/%d/channel", id)
	send := p("/conversations/%d/messages", id)
	schedule := p("/conversations/%d/scheduled-messages", id)
	queued := map[string]any{"body": "scheduled", "send_at": time.Now().Add(time.Hour)}
	scheduled := idOf(b.req("POST", schedule, queued, 201))
	reschedule := p("/conversations/%d/scheduled-messages/%d", id, scheduled)
	next := map[string]any{"send_at": time.Now().Add(2 * time.Hour)}
	a.req("PATCH", reschedule, next, 409)
	b.req("PATCH", reschedule, map[string]any{"send_at": time.Now()}, 422)
	b.req("PATCH", reschedule, next, 204)
	enabled := map[string]bool{"enabled": true}
	c.req("GET", path, nil, 404)
	b.req("PUT", path, enabled, 403)
	a.req("PUT", path, enabled, 204)
	b.req("GET", path, nil, 403)
	b.req("POST", send, map[string]any{"body": "forbidden"}, 403)
	b.req("POST", schedule, queued, 403)
	b.req("POST", p("/conversations/%d/topics", id), map[string]any{"title": "forbidden"}, 403)
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE scheduled_messages SET send_at=now() WHERE conversation_id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if err := s.PublishDueMessages(t.Context()); err != nil {
		t.Fatal(err)
	}
	if items(b.req("GET", schedule, nil, 200))[0].(map[string]any)["status"] != "failed" {
		t.Fatal("queued send ignored role change")
	}
	if len(items(b.req("GET", p("/conversations?folder=channels"), nil, 200))) != 1 || len(items(a.req("GET", p("/conversations?folder=groups"), nil, 200))) != 0 {
		t.Fatal("channel filtering failed")
	}
	mid := idOf(a.req("POST", send, map[string]string{"body": "new post"}, 201))
	b.req("POST", p("/conversations/%d/read", id), map[string]any{"up_to": mid}, 200)
	b.req("PUT", p("/conversations/%d/messages/%d/reaction", id, mid), map[string]any{"emoji": "👍"}, 204)
	stats := a.req("GET", path, nil, 200)
	for _, key := range []string{"posts", "reach", "views", "reactions", "subscribers"} {
		if stats[key] != float64(1) {
			t.Fatalf("wrong %s: %v", key, stats)
		}
	}
	a.req("PUT", path, map[string]bool{"enabled": false}, 204)
	b.req("POST", send, map[string]string{"body": "open"}, 201)
}

func TestChatBusinessReply(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "business_one"), register(t, ts, "businessb")
	business := p("/messages/business")
	b.req("PUT", business, map[string]any{"auto_reply": "Away", "templates": []string{"Hello"}}, 200)
	if a.req("GET", business, nil, 200)["auto_reply"] != "" {
		t.Fatal("private settings visible to sender")
	}
	b.req("PUT", business, map[string]any{"auto_reply": "Away", "templates": []string{"  "}}, 422)
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]string{"body": "one"}, 201)
	id := int64(m["conversation_id"].(float64))
	path := p("/conversations/%d/messages", id)
	a.req("POST", path, map[string]string{"body": "two"}, 201)
	messages := items(a.req("GET", path, nil, 200))
	if len(messages) != 3 || messages[1].(map[string]any)["body"] != "Away" {
		t.Fatalf("auto reply cooldown: %v", messages)
	}
	if items(b.req("GET", p("/conversations"), nil, 200))[0].(map[string]any)["unread"] != float64(2) {
		t.Fatal("auto reply changed read receipts")
	}
	a.req("PUT", business, map[string]any{"auto_reply": "Here", "templates": []string{}}, 200)
	b.req("POST", path, map[string]any{"ciphertext": []byte("encrypted"), "nonce": []byte("nonce")}, 201)
	if len(items(a.req("GET", path, nil, 200))) != 4 {
		t.Fatal("auto reply to ciphertext")
	}
}

func TestChatVoiceConsent(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "voiceauthor"), register(t, ts, "voicereader"), register(t, ts, "voiceother")
	vid := "1c61ab8d-17c1-45b6-a48b-fb1a3a13ae15"
	if err := s.store.CreateVoice(t.Context(), vid, a.ID, 12); err != nil {
		t.Fatal(err)
	}
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"attachments": []map[string]string{{"kind": "voice", "id": vid}}}, 201)
	id := int64(m["conversation_id"].(float64))
	mid := idOf(m)
	path := p("/conversations/%d/messages/%d/transcribe", id, mid)
	consent := p("/voice/%s/transcription-consent", vid)
	local := p("/conversations/%d/messages/%d/local-voice-access", id, mid)
	localReq := map[string]any{"voice_id": vid}
	c.req("POST", local, localReq, 404)
	b.req("POST", local, localReq, 403)
	a.req("POST", local, map[string]any{"voice_id": "invalid"}, 422)
	if a.req("POST", local, localReq, 200)["allowed"] != true {
		t.Fatal("owner cannot transcribe locally")
	}
	req := map[string]any{"consent": true, "voice_id": vid}
	c.req("POST", path, req, 404)
	b.req("POST", path, map[string]any{"voice_id": vid}, 422)
	b.req("PUT", consent, map[string]bool{"allowed": true}, 404)
	check := func(want string) {
		t.Helper()
		r := b.req("POST", path, req, 403)
		if r["error"].(map[string]any)["code"] != want {
			t.Fatalf("expected %s, got %v", want, r)
		}
	}
	check("voice_consent_required")
	a.req("PUT", consent, map[string]bool{"allowed": true}, 204)
	check("speech_disabled")
	if b.req("POST", local, localReq, 200)["allowed"] != true {
		t.Fatal("access should not require a provider")
	}
	a.req("PUT", consent, map[string]bool{"allowed": false}, 204)
	check("voice_consent_required")
	b.req("POST", local, localReq, 403)
	a.req("DELETE", p("/conversations/%d/messages/%d", id, mid), nil, 200)
	b.req("POST", path, req, 404)
	a.req("POST", local, localReq, 404)
}

func TestVoiceForm(t *testing.T) {
	path := filepath.Join(t.TempDir(), "voice.mp3")
	if err := os.WriteFile(path, []byte("voice sample"), 0600); err != nil {
		t.Fatal(err)
	}
	body, mimeType, err := voiceForm(path, "speech")
	if err != nil {
		t.Fatal(err)
	}
	_, params, err := mime.ParseMediaType(mimeType)
	if err != nil {
		t.Fatal(err)
	}
	data, err := multipart.NewReader(body, params["boundary"]).ReadForm(1024)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = data.RemoveAll() }()
	if data.Value["model"][0] != "speech" || data.Value["response_format"][0] != "json" || data.File["file"][0].Filename != "voice.mp3" {
		t.Fatal(data.Value)
	}
	f, err := data.File["file"][0].Open()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	content, err := io.ReadAll(f)
	if err != nil || string(content) != "voice sample" {
		t.Fatal("bad audio", err)
	}
	if err := os.WriteFile(path, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if _, _, err := voiceForm(path, "speech"); err == nil {
		t.Fatal("accepted empty audio")
	}
}

func TestValidChatSchedule(t *testing.T) {
	now := time.Date(2026, time.January, 2, 15, 4, 0, 0, time.UTC)
	for offset, expected := range map[time.Duration]bool{
		-time.Hour: false, 29 * time.Second: false, 30 * time.Second: true, 365 * 24 * time.Hour: true, 365*24*time.Hour + time.Second: false,
	} {
		if validChatSchedule(now.Add(offset), now) != expected {
			t.Errorf("boundary %v", offset)
		}
	}
}
