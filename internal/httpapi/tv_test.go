package httpapi

import (
	"os"
	"os/exec"
	"socialnet/internal/store"
	"strings"
	"testing"
)

func TestTVPairQueueAndKaraoke(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "tvowner"), register(t, ts, "tvother")
	tv := newClient(t, ts.URL)
	call := func(path string, in any, status int) map[string]any {
		t.Helper()
		got, out := tv.do("POST", p("/tv/"+path), "", in)
		if got != status {
			t.Fatalf("%s: %d %v", path, got, out)
		}
		return out
	}
	start := call("open", map[string]any{}, 200)
	if !tvPin.MatchString(start["code"].(string)) || !strings.HasPrefix(start["qr"].(string), "data:image/svg+xml;base64,") {
		t.Fatal("pairing")
	}
	link := map[string]any{"code": start["code"]}
	call("link", link, 401)
	remote := a.req("POST", p("/tv/link"), link, 200)
	b.req("POST", p("/tv/link"), link, 404)
	pulse := map[string]any{"screen": start["screen"], "state": "idle"}
	if call("pulse", pulse, 200)["challenge"] != remote["challenge"] {
		t.Fatal("challenge mismatch")
	}
	command := map[string]any{"controller": remote["controller"], "action": "load"}
	a.req("POST", p("/tv/control"), command, 409)
	b.req("POST", p("/tv/control"), command, 404)
	pulse["action"] = "accept"
	if call("pulse", pulse, 200)["confirmed"] != true {
		t.Fatal("not confirmed")
	}
	delete(pulse, "action")
	id := "ac911f89-03c5-44ce-8a63-272a9e5665a7"
	path := store.AudioURL(id)
	if err := s.store.CreateTrack(t.Context(), store.NewTrack{ID: id, UploaderID: a.ID, Title: "Трек", Artist: "Дуэт", DurationSec: 54, Size: 1024, SourceSHA: make([]byte, 32)}); err != nil {
		t.Fatal(err)
	}
	a.req("PUT", p("/tracks/"+id+"/lyrics"), map[string]string{"text": "[00:00.10]One\n[00:02.34]Two"}, 200)
	for _, bad := range []string{"https://other.test" + path, path + "?secret=hidden", "/video/" + id + "/bad.mp4"} {
		command["paths"] = []string{bad}
		a.req("POST", p("/tv/control"), command, 422)
	}
	command["paths"] = []string{path, path}
	command["position"] = 600
	command["index"] = 1
	a.req("POST", p("/tv/control"), command, 200)
	payload := call("pulse", pulse, 200)
	if len(items(payload)) != 2 || payload["position"] != 600.0 || payload["index"] != 1.0 {
		t.Fatal(payload)
	}
	pulse["applied"] = payload["revision"]
	pulse["state"] = "playing"
	pulse["index"] = 1
	if call("pulse", pulse, 200)["items"] != nil {
		t.Fatal("replayed load")
	}
	lyrics := map[string]any{"screen": start["screen"], "url": path}
	if len(call("lyrics", lyrics, 200)["cues"].([]any)) != 2 {
		t.Fatal("no lyrics")
	}
	command["action"] = "status"
	if a.req("POST", p("/tv/control"), command, 200)["title"] != "Трек" {
		t.Fatal("no title")
	}
	command["action"] = "pause"
	a.req("POST", p("/tv/control"), command, 200)
	if call("pulse", pulse, 200)["action"] != "pause" {
		t.Fatal("lost command")
	}
	command["action"] = "close"
	a.req("POST", p("/tv/control"), command, 200)
	call("pulse", pulse, 404)
	call("lyrics", lyrics, 404)
	start = call("open", map[string]any{}, 200)
	if _, err := s.store.Pool().Exec(t.Context(), "UPDATE tv_links SET expires_at=now()-interval '1 minute'"); err != nil {
		t.Fatal(err)
	}
	a.req("POST", p("/tv/link"), map[string]any{"code": start["code"]}, 404)
}

func TestTVBrowser(t *testing.T) {
	if os.Getenv("TEST_TV_BROWSER") != "1" {
		t.Skip("requires Playwright and Chromium")
	}
	ts, _, _ := setupFull(t, 1000)
	u := register(t, ts, "tvbrowser")
	audio := genMedia(t, "song.mp3", "-f", "lavfi", "-i", "sine=frequency=350:duration=18")
	code, track := uploadFile(t, ts, u, p("/tracks"), "song.mp3", audio, map[string]string{"title": "Вечерний город", "artist": "Студия"})
	if code != 201 {
		t.Fatal(code)
	}
	id := track["id"].(string)
	u.req("PUT", p("/tracks/"+id+"/lyrics"), map[string]string{"text": "[00:00.00]Первая строка\n[00:02.00]Вторая строка\n[00:09.00]Третья строка"}, 200)
	cmd := exec.Command("node", "../../web/tools/test-tv-pair.cjs", ts.URL, store.AudioURL(id))
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("%v %s", err, out)
	}
	t.Log(string(out))
}
