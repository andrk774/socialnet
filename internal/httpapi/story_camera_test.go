package httpapi

import (
	"io"
	"log/slog"
	"net/http"
	"os"
	"socialnet/internal/worker"
	"testing"
)

func TestStoryCameraRecording(t *testing.T) {
	needFFmpeg(t)
	ts, s, _ := setupFull(t, 1000)
	author, friend, other := register(t, ts, "cameraauthor"), register(t, ts, "camerafriend"), register(t, ts, "cameragest")
	befriend(t, author, friend)
	wk := &worker.Worker{Store: s.store, AV: s.avStore, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	var clip []byte
	if file := os.Getenv("MANGO_TEST_STORY_RECORDING"); file != "" {
		var err error
		clip, err = os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
	} else {
		clip = genMedia(t, "motion.webm", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=15:duration=2", "-c:v", "libvpx", "-deadline", "realtime")
	}
	code, v := uploadFile(t, ts, author, "/api/v1/stories/video", "story.webm", clip, nil)
	if code != 202 || v["status"] != "processing" {
		t.Fatalf("upload: %d %v", code, v)
	}
	vid := v["id"].(string)
	video := p("/videos/%s", vid)
	friend.req("GET", video, nil, 404)
	if did, err := wk.ProcessOne(t.Context()); !did || err != nil {
		t.Fatalf("worker %v %v", did, err)
	}
	got := author.req("GET", video, nil, 200)
	if got["status"] != "ready" {
		t.Fatal("recording unavailable")
	}
	uri, ok := got["mp4_url"].(string)
	if !ok || uri == "" {
		t.Fatal("no playable MP4")
	}
	direct := func(u *tuser, want int) {
		r, e := http.NewRequest("GET", ts.URL+uri, nil)
		if e != nil {
			t.Fatal(e)
		}
		if u != nil {
			r.Header.Set("Authorization", "Bearer "+u.Token)
		}
		r.Header.Set("Range", "bytes=0-15")
		res, e := http.DefaultClient.Do(r)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		if res.StatusCode != want {
			t.Fatalf("media status %d, expected %d", res.StatusCode, want)
		}
		if want == 206 && res.Header.Get("Cache-Control") != "private, no-store" {
			t.Fatal("protected video must not be cached")
		}
	}
	direct(friend, 404)
	direct(nil, 404)
	friend.req("GET", video, nil, 404)
	other.req("POST", p("/stories"), map[string]any{"video_id": vid}, 422)
	author.req("PUT", p("/stories/preferences"), map[string]any{"audience": "friends"}, 200)
	story := author.req("POST", p("/stories"), map[string]any{"video_id": vid}, 201)
	id := int64(story["id"].(float64))
	friend.req("GET", video, nil, 200)
	direct(friend, 206)
	direct(other, 404)
	direct(nil, 404)
	other.req("GET", video, nil, 404)
	if n := len(friend.req("GET", p("/users/%d/stories", author.ID), nil, 200)["items"].([]any)); n != 1 {
		t.Fatalf("stories %d", n)
	}
	if rows, err := s.store.UserVideos(t.Context(), author.ID, true, 50); err != nil || len(rows) != 0 {
		t.Fatal("story appeared in library")
	}
	// A previously issued media URL must still obey the current audience and account state.
	author.req("PUT", p("/stories/preferences"), map[string]any{"audience": "only_me"}, 200)
	direct(friend, 404)
	direct(author, 206)
	author.req("PUT", p("/stories/preferences"), map[string]any{"audience": "friends"}, 200)
	update := func(query string, args ...any) {
		t.Helper()
		if _, err := s.store.Pool().Exec(t.Context(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	update("INSERT INTO blocks(blocker_id,blocked_id) VALUES($1,$2)", friend.ID, author.ID)
	direct(friend, 404)
	update("DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2", friend.ID, author.ID)
	direct(friend, 206)
	update("UPDATE users SET deleted_at=now() WHERE id=$1", author.ID)
	direct(friend, 404)
	update("UPDATE users SET deleted_at=NULL WHERE id=$1", author.ID)
	direct(friend, 206)
	author.req("DELETE", p("/stories/%d", id), nil, 204)
	friend.req("GET", video, nil, 404)
	direct(friend, 404)
	author.req("POST", p("/stories"), map[string]any{"video_id": vid}, 201)
	if _, err := s.store.Pool().Exec(t.Context(), "UPDATE stories SET created_at=now()-interval '26 hours',expires_at=now()-interval '2 hours' WHERE video_id=$1::uuid", vid); err != nil {
		t.Fatal(err)
	}
	friend.req("GET", video, nil, 404)
	direct(friend, 404)
}
