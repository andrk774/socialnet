package httpapi

import (
	"fmt"
	"testing"
)

func TestCommunityManagement(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bob"), register(t, ts, "carl")
	id := idOf(a.req("POST", p("/communities"), map[string]any{"name": "Managed", "slug": "managed", "visibility": "closed"}, 201))
	base := p("/communities/%d", id)
	b.req("GET", base+"/management", nil, 403)
	b.req("GET", base+"/audit", nil, 403)
	b.req("POST", base+"/invitations", map[string]any{"username": "carl"}, 403)
	a.req("POST", base+"/invitations", map[string]any{"username": "bob"}, 200)
	if len(items(b.req("GET", p("/community-invitations"), nil, 200))) != 1 {
		t.Fatal("missing invitation")
	}
	c.req("POST", base+"/invitation", map[string]any{"accept": true}, 404)
	b.req("POST", base+"/invitation", map[string]any{"accept": true}, 200)
	a.req("PUT", base+fmt.Sprintf("/members/%d/role", b.ID), map[string]any{"role": "admin"}, 200)
	b.req("POST", base+"/bans", map[string]any{"username": "alice"}, 403)
	a.req("POST", base+"/bans", map[string]any{"username": "bob"}, 200)
	b.req("POST", base+"/join", nil, 403)
	a.req("POST", base+"/invitations", map[string]any{"username": "bob"}, 409)
	a.req("POST", base+"/bans", map[string]any{"username": "bob", "remove": true}, 200)
	a.req("GET", base+"/longpoll?wait=0", nil, 409)
	settings := map[string]any{"messages_enabled": false, "bot_enabled": true, "longpoll_enabled": true, "events": []string{"group_join"}}
	a.req("PUT", base+"/management", settings, 200)
	a.req("POST", base+"/invitations", map[string]any{"username": "carl"}, 200)
	c.req("POST", base+"/invitation", map[string]any{"accept": true}, 200)
	out := a.req("GET", base+"/longpoll?wait=0", nil, 200)
	if len(items(out)) != 1 {
		t.Fatal("event missing", out)
	}
	cursor := int64(out["cursor"].(float64))
	if len(items(a.req("GET", base+fmt.Sprintf("/longpoll?wait=0&after=%d", cursor), nil, 200))) != 0 {
		t.Fatal("cursor replay")
	}
	if len(items(a.req("GET", base+"/audit?action=bans&role=owner", nil, 200))) != 2 {
		t.Fatal("audit filter")
	}
	token := a.req("POST", base+"/bot/tokens", map[string]any{"name": "test", "scopes": []string{"messages"}}, 201)
	botID := int64(token["bot_user_id"].(float64))
	c.req("POST", p("/users/%d/messages", botID), map[string]any{"body": "blocked by settings"}, 403)
	settings["bot_enabled"] = false
	a.req("PUT", base+"/management", settings, 200)
	if status, _ := c.do("GET", p("/conversations"), token["token"].(string), nil); status != 403 {
		t.Fatalf("disabled bot token returned %d", status)
	}
}

func TestCommunityBanClearsPendingRequest(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	owner, member := register(t, ts, "owner"), register(t, ts, "member")
	id := idOf(owner.req("POST", p("/communities"), map[string]any{"name": "Closed", "slug": "closed", "visibility": "closed"}, 201))
	base := p("/communities/%d", id)
	member.req("POST", base+"/join", nil, 202)
	owner.req("POST", base+"/bans", map[string]any{"username": "member"}, 200)
	if len(items(owner.req("GET", base+"/requests", nil, 200))) != 0 {
		t.Fatal("banned user retained in join requests")
	}
	owner.req("POST", base+fmt.Sprintf("/requests/%d/approve", member.ID), nil, 404)
	member.req("POST", base+"/join", nil, 403)
}
