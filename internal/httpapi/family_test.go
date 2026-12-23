package httpapi

import "testing"

func TestFamilyControls(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	owner, guardian, other := register(t, ts, "owner"), register(t, ts, "guardian"), register(t, ts, "unrelated")
	path := p("/users/me/family")
	privacy := p("/users/me/privacy")
	invite := map[string]any{"action": "invite", "username": "@guardian", "consent": true}
	owner.req("POST", path, invite, 409)
	befriend(t, owner, guardian)
	owner.req("POST", path, map[string]any{"action": "invite", "username": "guardian"}, 422)
	owner.req("POST", path, invite, 204)
	owner.req("POST", path, invite, 409)
	list := items(guardian.req("GET", path, nil, 200))
	if len(list) != 1 {
		t.Fatal(list)
	}
	link := list[0].(map[string]any)
	if link["role"] != "guardian" || link["active"] != false || link["username"] != "owner" || len(link) != 5 {
		t.Fatal(link)
	}
	if len(items(other.req("GET", path, nil, 200))) > 0 {
		t.Fatal("unexpected family visibility")
	}
	owner.req("PATCH", privacy, map[string]any{"online_visibility": "only_me", "searchable": true}, 200)
	accept := map[string]any{"action": "accept", "id": link["id"], "pin": "654321"}
	guardian.req("POST", path, accept, 422)
	accept["consent"] = true
	other.req("POST", path, accept, 409)
	owner.req("POST", path, accept, 409)
	guardian.req("POST", path, accept, 204)
	guardian.req("POST", path, accept, 409)
	actual := owner.req("GET", p("/users/me"), nil, 200)["privacy"].(map[string]any)
	if actual["online_visibility"] != "only_me" || actual["profile_visibility"] != "friends" || actual["searchable"] != false || actual["message_privacy"] != "friends" {
		t.Fatal(actual)
	}
	for _, key := range []string{"profile_visibility", "friends_visibility", "message_privacy", "online_visibility"} {
		owner.req("PATCH", privacy, map[string]any{key: "everyone"}, 403)
	}
	owner.req("PATCH", privacy, map[string]any{"searchable": true}, 403)
	owner.req("PATCH", privacy, map[string]any{"friends_visibility": "only_me"}, 200)
	mode := map[string]any{"action": "mode", "id": link["id"], "pin": "111111", "mode": "private"}
	guardian.req("POST", path, mode, 403)
	mode["pin"] = "654321"
	guardian.req("POST", path, mode, 204)
	owner.req("PATCH", privacy, map[string]any{"message_privacy": "friends"}, 403)
	actual = owner.req("GET", p("/users/me"), nil, 200)["privacy"].(map[string]any)
	if actual["message_privacy"] != "nobody" || actual["profile_visibility"] != "only_me" {
		t.Fatal(actual)
	}
	leave := map[string]any{"action": "leave", "id": link["id"]}
	other.req("POST", path, leave, 409)
	owner.req("POST", path, leave, 204)
	owner.req("PATCH", privacy, map[string]any{"searchable": true}, 200)
	owner.req("POST", path, invite, 204)
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE family_controls SET created_at=now()-interval '8 days'`); err != nil {
		t.Fatal(err)
	}
	if len(items(guardian.req("GET", path, nil, 200))) != 0 {
		t.Fatal("expired invitation")
	}
	owner.req("POST", path, invite, 204)
	owner.req("POST", p("/users/%d/block", guardian.ID), nil, 204)
	if len(items(guardian.req("GET", path, nil, 200))) != 0 {
		t.Fatal("block should remove family link")
	}
}
