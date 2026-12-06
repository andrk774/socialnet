package httpapi

import (
	"log/slog"
	"net/http"
	"socialnet/internal/worker"
	"testing"
)

func TestResumableVideoAndEditing(t *testing.T) {
	needFFmpeg(t)
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	data := genMedia(t, "video.mp4", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p")
	id := idOf(a.req("POST", p("/resumable-videos"), map[string]any{"name": "video.mp4", "title": "Resume", "size": len(data)}, 201))
	b.req("GET", p("/resumable-videos/%d", id), nil, 404)
	a.req("POST", p("/resumable-videos/%d/complete", id), nil, 409)
	for offset, part := 0, 0; offset < len(data); offset, part = offset+uploadChunkSize, part+1 {
		chunk := data[offset:min(len(data), offset+uploadChunkSize)]
		a.req("PUT", p("/resumable-videos/%d/chunks/%d", id, part), map[string]any{"data": chunk}, 200)
	}
	state := a.req("GET", p("/resumable-videos/%d", id), nil, 200)
	if len(state["parts"].([]any)) == 0 {
		t.Fatal("no resumable parts")
	}
	result := a.req("POST", p("/resumable-videos/%d/complete", id), nil, 202)
	vid := result["id"].(string)
	if again := a.req("POST", p("/resumable-videos/%d/complete", id), nil, 202); again["id"] != vid {
		t.Fatal("duplicate finalization")
	}
	worker := &worker.Worker{Store: s.store, AV: s.avStore, Log: slog.Default()}
	// Simulate an exhausted infrastructure failure while the original file survives.
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE jobs SET status='failed' WHERE payload->>'video_id'=$1;`, vid); err != nil {
		t.Fatal(err)
	}
	if err := s.store.VideoFailed(t.Context(), vid, "test failure"); err != nil {
		t.Fatal(err)
	}
	b.req("POST", p("/videos/%s/retry", vid), nil, 404)
	a.req("POST", p("/videos/%s/retry", vid), nil, 202)
	a.req("POST", p("/videos/%s/retry", vid), nil, 409)
	if _, err := worker.ProcessOne(t.Context()); err != nil {
		t.Fatal(err)
	}
	b.req("POST", p("/videos/%s/edit-media", vid), map[string]any{"action": "cover", "start": 1}, 403)
	a.req("POST", p("/videos/%s/edit-media", vid), map[string]any{"action": "cover", "start": 1}, 200)
	a.req("PUT", p("/videos/%s/audience", vid), map[string]any{"audience": "only_me"}, 200)
	b.req("GET", p("/videos/%s/experience", vid), nil, 404)
	for _, token := range []string{"", b.Token, a.Token} {
		req, _ := http.NewRequest("GET", ts.URL+"/video/"+vid+"/poster.jpg", nil)
		if token != "" {
			req.AddCookie(&http.Cookie{Name: "media_access", Value: token})
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		want := 404
		if token == a.Token {
			want = 200
		}
		if res.StatusCode != want {
			t.Fatalf("raw private video: %d want %d", res.StatusCode, want)
		}
	}
	clip := a.req("POST", p("/videos/%s/edit-media", vid), map[string]any{"action": "trim", "start": 0, "end": 1.5}, 202)
	if clip["id"] == vid {
		t.Fatal("trim replaced source")
	}
	if _, err := worker.ProcessOne(t.Context()); err != nil {
		t.Fatal(err)
	}
	if v, err := s.store.Video(t.Context(), clip["id"].(string)); err != nil || v.Audience != "only_me" {
		t.Fatalf("fragment privacy: %v %v", v, err)
	}
}
