package httpapi

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestPrivateVideoMessages(t *testing.T) {
	needFFmpeg(t)
	ts, _, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "anna"), register(t, ts, "bob"), register(t, ts, "eve")
	video := genMedia(t, "note.mp4", "-f", "lavfi", "-i", "color=c=blue:s=320x240:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p")
	code, v := uploadFile(t, ts, a, "/api/v1/video-messages", "note.mp4", video, nil)
	if code != 201 {
		t.Fatalf("upload %d %v", code, v)
	}
	id := v["id"].(string)
	url := v["url"].(string)
	check := func(u *tuser, status int) {
		t.Helper()
		r, _ := http.NewRequest("GET", ts.URL+url, nil)
		r.Header.Set("Authorization", "Bearer "+u.Token)
		r.Header.Set("Range", "bytes=0-31")
		resp, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		data, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != status {
			t.Fatalf("GET %d want %d: %s", resp.StatusCode, status, data)
		}
		if status == 206 && (!strings.Contains(resp.Header.Get("Cache-Control"), "private") || len(data) != 32 || resp.Header.Get("Content-Type") != "video/mp4") {
			t.Fatal("invalid private video response")
		}
	}
	check(a, 206)
	check(b, 404)
	b.req("POST", p("/users/%d/messages", a.ID), map[string]any{"attachments": []any{map[string]string{"kind": "video", "id": id}}}, 422)
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"attachments": []any{map[string]string{"kind": "video", "id": id}}}, 201)
	att := m["attachments"].([]any)[0].(map[string]any)
	if att["kind"] != "video" || att["url"] != url {
		t.Fatal(att)
	}
	check(b, 206)
	check(c, 404)
	a.req("DELETE", p("/conversations/%d/messages/%d", int64(m["conversation_id"].(float64)), int64(m["id"].(float64))), nil, 200)
	check(b, 404)
}

func TestStreamingChatRecordings(t *testing.T) {
	needFFmpeg(t)
	ts, _, _ := setupFull(t, 1000)
	user := register(t, ts, "speaker")
	for _, tc := range []struct {
		path   string
		media  []string
		status int
	}{
		{"/voice", []string{"-f", "lavfi", "-i", "anullsrc=r=48000:d=1.1", "-c:a", "libopus"}, 201},
		{"/video-messages", []string{"-f", "lavfi", "-i", "color=blue:s=128x96:d=1.1", "-c:v", "libvpx"}, 201},
		{"/voice", []string{"-f", "lavfi", "-i", "anullsrc=r=48000:d=0.2", "-c:a", "libopus"}, 422},
	} {
		data := genMedia(t, "stream.webm", append(tc.media, "-live", "1")...)
		status, result := uploadFile(t, ts, user, "/api/v1"+tc.path, "stream.webm", data, nil)
		if status != tc.status || (status == 201 && result["duration_sec"] != float64(1)) {
			t.Fatalf("%s: %d %v", tc.path, status, result)
		}
	}
}
