package httpapi

import (
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"testing"
	"time"
)

func TestFrontendSocialWorkflows(t *testing.T) {
	if testing.Short() {
		t.Skip("short")
	}
	node, err := exec.LookPath("node")
	if err != nil || exec.Command(node, "-e", "require('playwright')").Run() != nil {
		t.Skip("Node and Playwright required")
	}
	_, file, _, _ := runtime.Caller(0)
	script := filepath.Join(filepath.Dir(file), "../../web/e2e/social-workflows.cjs")
	ts, _, _ := setupFull(t, 1000)
	a, b := register(t, ts, "teamone"), register(t, ts, "teamtwo")
	cid := idOf(a.req("POST", p("/communities"), map[string]any{"name": "Alpine", "slug": "alpine"}, 201))
	a.req("POST", p("/posts"), map[string]any{"text": "Northcamp for June", "community_id": cid}, 201)
	a.req("POST", p("/posts"), map[string]any{"text": "Hiking #trails"}, 201)
	a.req("POST", p("/communities/%d/sections/wiki", cid), map[string]any{"title": "Log", "body": "Northcamp guide"}, 200)
	event := idOf(a.req("POST", p("/events"), map[string]any{"kind": "event", "title": "Team reunion", "starts_at": time.Now().UTC().Add(50 * time.Minute), "community_id": cid}, 201))
	a.req("POST", p("/photo-albums"), map[string]any{"title": "Alpine album"}, 201)
	_, photo := upload(t, ts, a, pngBytes(30, 20))
	_, route := uploadFile(t, ts, a, "/api/v1/routes", "trip.gpx", []byte(hikeGPX()), nil)
	msg := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "Original message"}, 201)
	cmd := exec.CommandContext(t.Context(), node, script, ts.URL, strconv.Itoa(int(cid)), strconv.Itoa(int(event)), route["id"].(string), photo["id"].(string), strconv.Itoa(int(msg["conversation_id"].(float64))), strconv.Itoa(int(b.ID)))
	out, err := cmd.CombinedOutput()
	t.Log(string(out))
	if err != nil {
		t.Fatal(err)
	}
}
