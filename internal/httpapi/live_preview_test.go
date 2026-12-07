package httpapi

import (
	"testing"
	"time"
)

func TestLivePostPreview(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	owner := register(t, ts, "owner")
	viewer := register(t, ts, "viewer")
	id := idOf(owner.req("POST", p("/live"), map[string]any{"title": "Community premiere", "starts_at": time.Now().Add(time.Hour)}, 201))
	path := p("/live/%d/preview", id)
	preview := viewer.req("GET", path, nil, 200)
	if preview["stream"].(map[string]any)["status"] != "scheduled" || preview["reminded"] != false {
		t.Fatal(preview)
	}
	if _, err := time.Parse(time.RFC3339Nano, preview["server_time"].(string)); err != nil {
		t.Fatal(err)
	}
	if len(preview) != 3 {
		t.Fatalf("preview must not include room signals or chat: %v", preview)
	}
	viewer.req("POST", p("/live/%d/action", id), map[string]any{"action": "remind"}, 200)
	viewer.req("POST", p("/live/%d/action", id), map[string]any{"action": "remind"}, 200)
	if viewer.req("GET", path, nil, 200)["reminded"] != true || owner.req("GET", path, nil, 200)["reminded"] != false {
		t.Fatal("reminder state must belong to the requesting user")
	}
	owner.req("POST", p("/live/%d/action", id), map[string]any{"action": "start"}, 200)
	if viewer.req("GET", path, nil, 200)["stream"].(map[string]any)["status"] != "live" {
		t.Fatal("preview did not reflect start")
	}
	owner.req("POST", p("/live/%d/action", id), map[string]any{"action": "end"}, 200)
	if viewer.req("GET", path, nil, 200)["stream"].(map[string]any)["status"] != "ended" {
		t.Fatal("preview did not reflect end")
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE users SET profile_visibility='only_me' WHERE id=(SELECT owner_id FROM live_streams WHERE id=$1)`, id); err != nil {
		t.Fatal(err)
	}
	viewer.req("GET", path, nil, 404)
	owner.req("GET", path, nil, 200)
	viewer.req("GET", p("/live/%d/preview", id+99999), nil, 404)
}
