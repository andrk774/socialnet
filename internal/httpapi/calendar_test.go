package httpapi

import (
	"testing"
	"time"
)

func TestPersonalReminder(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "cala"), register(t, ts, "calb")
	start := time.Now().UTC().Add(2 * time.Hour)
	id := idOf(a.req("POST", p("/events"), map[string]any{"kind": "event", "title": "Meeting", "starts_at": start}, 201))
	path := p("/events/%d", id)
	due := func(u *tuser, want int) {
		if got := len(items(u.req("GET", p("/events/due"), nil, 200))); got != want {
			t.Fatalf("%d want %d", got, want)
		}
	}
	set := func(n int) { b.req("PUT", path+"/reminder", map[string]any{"minutes": n}, 200) }
	set(30)
	due(b, 0)
	set(180)
	due(b, 1)
	due(a, 0)
	if len(items(b.req("GET", p("/events"), nil, 200))) != 1 {
		t.Fatal("personal calendar")
	}
	a.req("PATCH", path, map[string]any{"starts_at": start.Add(24 * time.Hour)}, 200)
	due(b, 0)
	set(0)
	due(b, 0)
	set(2880)
	due(b, 1)
	a.req("DELETE", path, nil, 204)
	due(b, 0)
}
