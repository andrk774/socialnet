package httpapi

import (
	"fmt"
	"testing"
)

func TestExternalLive(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a := register(t, ts, "owner")
	for _, u := range []string{"javascript:alert(1)", "http://example.com/live", "https://user:password@example.com/live", "https:///live"} {
		a.req("POST", p("/live"), map[string]any{"title": "External", "external_url": u}, 422)
	}
	id := idOf(a.req("POST", p("/live"), map[string]any{"title": "External", "external_url": "https://example.com/live"}, 201))
	action := p("/live/%d/action", id)
	a.req("POST", action, map[string]any{"action": "start"}, 200)
	for i := 0; i < 9; i++ {
		b := register(t, ts, fmt.Sprintf("viewer%d", i))
		b.req("POST", action, map[string]any{"action": "join"}, 200)
		b.req("POST", action, map[string]any{"action": "end"}, 403)
	}
	a.req("POST", action, map[string]any{"action": "offer"}, 422)
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE live_streams SET heartbeat_at=now()-interval '5 minutes' WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if err := s.liveMaintenance(t.Context()); err != nil {
		t.Fatal(err)
	}
	stream := a.req("GET", p("/live/%d", id), nil, 200)["stream"].(map[string]any)
	if stream["status"] != "live" || stream["external_url"] != "https://example.com/live" {
		t.Fatal(stream)
	}
	a.req("POST", action, map[string]any{"action": "end"}, 200)
	a.req("POST", action, map[string]any{"action": "join"}, 409)
}
