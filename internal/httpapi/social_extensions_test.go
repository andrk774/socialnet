package httpapi

import (
	"socialnet/internal/store"
	"strconv"
	"sync"
	"testing"
	"time"
)

func TestCollectionsPrivacy(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	secret := idOf(a.req("POST", p("/posts"), map[string]any{"text": "secret", "audience": "only_me"}, 201))
	c := idOf(a.req("POST", p("/collections"), map[string]any{"title": "Saved", "visibility": "private"}, 201))
	a.req("POST", p("/collections/%d/items", c), map[string]any{"kind": "post", "target": strconv.FormatInt(secret, 10)}, 200)
	b.req("GET", p("/collections/%d", c), nil, 404)
	a.req("PATCH", p("/collections/%d", c), map[string]any{"title": "Saved", "visibility": "public"}, 200)
	if len(items(b.req("GET", p("/collections/%d", c), nil, 200))) != 0 {
		t.Fatal("private post leaked through collection")
	}
	b.req("PATCH", p("/collections/%d", c), map[string]any{"title": "stolen", "visibility": "public"}, 403)
	a.req("POST", p("/collections/%d/items", c), map[string]any{"kind": "link", "target": "javascript:alert(1)"}, 404)
}

func TestLiveSignallingPrivacy(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bob"), register(t, ts, "carol")
	id := idOf(a.req("POST", p("/live"), map[string]any{"title": "Test"}, 201))
	path := p("/live/%d/action", id)
	b.req("POST", path, map[string]any{"action": "start"}, 403)
	a.req("POST", path, map[string]any{"action": "start"}, 200)
	b.req("POST", path, map[string]any{"action": "join"}, 200)
	a.req("POST", path, map[string]any{"action": "offer", "user_id": b.ID, "generation": 1, "sdp": "v=0\r\n"}, 200)
	if n := len(c.req("GET", p("/live/%d", id), nil, 200)["signals"].([]any)); n != 0 {
		t.Fatal("signal leaked")
	}
	if n := len(b.req("GET", p("/live/%d", id), nil, 200)["signals"].([]any)); n != 1 {
		t.Fatal("missing own signal")
	}
	b.req("POST", path, map[string]any{"action": "chat", "body": "hello"}, 200)
	m := idOf(a.req("GET", p("/live/%d", id), nil, 200)["chat"].([]any)[0].(map[string]any))
	b.req("POST", path, map[string]any{"action": "delete", "message_id": m}, 403)
	a.req("POST", path, map[string]any{"action": "moderator", "user_id": c.ID}, 200)
	c.req("POST", path, map[string]any{"action": "pin", "message_id": m}, 200)
	b.req("POST", path, map[string]any{"action": "remind"}, 200)
	if err := s.liveMaintenance(t.Context()); err != nil {
		t.Fatal(err)
	}
	if err := s.liveMaintenance(t.Context()); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM notifications WHERE type='live_reminder' AND user_id=$1`, b.ID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("reminders: %d %v", n, err)
	}
	vid := "22222222-2222-4222-8222-222222222222"
	if err := s.store.CreateVideo(t.Context(), store.NewVideo{ID: vid, OwnerID: a.ID, Title: "Recording", SourceSHA: make([]byte, 32), Format: "mov"}); err != nil {
		t.Fatal(err)
	}
	a.req("POST", path, map[string]any{"action": "recording", "video_id": vid}, 200)
	if b.req("GET", p("/live/%d", id), nil, 200)["stream"].(map[string]any)["recording_id"] != nil {
		t.Fatal("unprocessed recording exposed")
	}
	if _, err := s.store.VideoReady(t.Context(), vid, 10, 640, 360, []string{"360p"}, "360p"); err != nil {
		t.Fatal(err)
	}
	if b.req("GET", p("/live/%d", id), nil, 200)["stream"].(map[string]any)["recording_id"] != vid {
		t.Fatal("ready recording not exposed")
	}
	a.req("PUT", p("/videos/%s/audience", vid), map[string]any{"audience": "only_me"}, 200)
	if b.req("GET", p("/live/%d", id), nil, 200)["stream"].(map[string]any)["recording_id"] != nil {
		t.Fatal("private recording exposed")
	}
}

func TestVideoExperienceAndAuthorStudio(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	id := "11111111-1111-4111-8111-111111111111"
	if err := s.store.CreateVideo(t.Context(), store.NewVideo{ID: id, OwnerID: a.ID, Title: "Clip", SourceSHA: make([]byte, 32), Format: "mov"}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.store.VideoReady(t.Context(), id, 100, 640, 360, []string{"360p"}, "360p"); err != nil {
		t.Fatal(err)
	}
	b.req("PUT", p("/videos/%s/captions", id), map[string]any{"content": "WEBVTT\n"}, 403)
	a.req("PUT", p("/videos/%s/captions", id), map[string]any{"content": "WEBVTT\n\n00:00.000 --> 00:03.000\nHello"}, 200)
	b.req("PUT", p("/videos/%s/progress", id), map[string]any{"position": 50, "watched": 15}, 200)
	b.req("PUT", p("/videos/%s/progress", id), map[string]any{"position": 500, "watched": 15}, 422)
	if pos := b.req("GET", p("/videos/%s/experience", id), nil, 200)["position"].(float64); pos != 50 {
		t.Fatalf("position %v", pos)
	}
	if len(items(b.req("GET", p("/video-history"), nil, 200))) != 1 {
		t.Fatal("missing video history")
	}
	pid := idOf(a.req("POST", p("/posts"), map[string]any{"text": "Public"}, 201))
	b.req("POST", p("/posts/%d/view", pid), nil, 204)
	b.req("POST", p("/posts/%d/view", pid), nil, 204)
	studio := a.req("GET", p("/author-studio"), nil, 200)
	if studio["posts"].([]any)[0].(map[string]any)["views"].(float64) != 1 {
		t.Fatal("view deduplication")
	}
	if studio["videos"].([]any)[0].(map[string]any)["reached_50"].(float64) != 1 {
		t.Fatal("video milestone")
	}
	if len(b.req("GET", p("/author-studio"), nil, 200)["posts"].([]any)) != 0 {
		t.Fatal("studio leaked")
	}
}

func TestCommunitySectionPermissions(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	c := idOf(a.req("POST", p("/communities"), map[string]any{"slug": "test_wiki", "name": "Wiki"}, 201))
	path := p("/communities/%d/sections/wiki", c)
	page := a.req("POST", path, map[string]any{"title": "Rules", "body": "First"}, 200)
	pid := idOf(page)
	b.req("POST", path, map[string]any{"title": "hack", "body": "text"}, 403)
	a.req("PUT", p("/communities/%d/sections/wiki/%d", c, pid), map[string]any{"title": "Rules", "body": "Second", "revision": 1}, 200)
	a.req("PUT", p("/communities/%d/sections/wiki/%d", c, pid), map[string]any{"title": "Rules", "body": "Stale", "revision": 1}, 409)
	if len(items(a.req("GET", p("/communities/%d/sections/wiki/%d/history", c, pid), nil, 200))) != 2 {
		t.Fatal("missing history")
	}
	a.req("PUT", path+"/permissions", map[string]any{"read_role": "member", "write_role": "editor"}, 200)
	b.req("GET", path, nil, 404)
	b.req("GET", p("/communities/%d/sections/wiki/%d/history", c, pid), nil, 404)
	b.req("POST", p("/communities/%d/join", c), nil, 204)
	b.req("GET", path, nil, 200)
	a.req("PUT", p("/communities/%d/members/%d/role", c, b.ID), map[string]any{"role": "moderator"}, 200)
	b.req("POST", path, map[string]any{"title": "Moderator page", "body": "Allowed"}, 200)
	b.req("PUT", path+"/permissions", map[string]any{"read_role": "everyone", "write_role": "member"}, 403)
}

func TestScheduledMessagesExactlyOnce(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	cid, err := s.store.CreateGroup(t.Context(), a.ID, "Test", []int64{b.ID})
	if err != nil {
		t.Fatal(err)
	}
	topic := idOf(a.req("POST", p("/conversations/%d/topics", cid), map[string]any{"title": "Planning"}, 200))
	a.req("POST", p("/conversations/%d/scheduled-messages", cid), map[string]any{"body": "later", "topic_id": topic, "send_at": time.Now().Add(time.Hour)}, 201)
	if _, err = s.store.Pool().Exec(t.Context(), `UPDATE scheduled_messages SET send_at=now()`); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for range 3 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if e := s.PublishDueMessages(t.Context()); e != nil {
				t.Error(e)
			}
		}()
	}
	wg.Wait()
	if n := len(items(b.req("GET", p("/conversations/%d/topics/%d/messages", cid, topic), nil, 200))); n != 1 {
		t.Fatalf("messages=%d", n)
	}
	a.req("POST", p("/conversations/%d/scheduled-messages", cid), map[string]any{"body": "removed", "send_at": time.Now().Add(time.Hour)}, 201)
	if err = s.store.RemoveChatMember(t.Context(), cid, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = s.store.Pool().Exec(t.Context(), `UPDATE scheduled_messages SET send_at=now() WHERE status='pending'`); err != nil {
		t.Fatal(err)
	}
	if err = s.PublishDueMessages(t.Context()); err != nil {
		t.Fatal(err)
	}
	var status string
	if err = s.store.Pool().QueryRow(t.Context(), `SELECT status FROM scheduled_messages WHERE body='removed'`).Scan(&status); err != nil || status != "failed" {
		t.Fatalf("%s %v", status, err)
	}
}
