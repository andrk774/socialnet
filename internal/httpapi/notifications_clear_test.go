package httpapi

import "testing"

func TestNotificationsClearOwnOnly(t *testing.T) {
	ts := setup(t, 1000)
	anna, bob, eve := register(t, ts, "anna"), register(t, ts, "bob"), register(t, ts, "eve")
	bob.req("POST", p("/users/%d/friend", anna.ID), nil, 200)
	bob.req("POST", p("/users/%d/friend", eve.ID), nil, 200)
	anna.req("DELETE", p("/notifications"), nil, 204)
	list := anna.req("GET", p("/notifications"), nil, 200)
	if len(items(list)) != 0 || list["unread"].(float64) != 0 {
		t.Fatal("notifications not cleared")
	}
	if len(items(eve.req("GET", p("/notifications"), nil, 200))) != 1 {
		t.Fatal("another user's notifications changed")
	}
	anna.req("DELETE", p("/notifications"), nil, 204)
}
