package httpapi

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"socialnet/internal/store"
)

func TestPrivateVideoFilesRequireOwner(t *testing.T) {
	ts, s, _ := setupFull(t, 100)
	owner, other := register(t, ts, "owner"), register(t, ts, "other")
	id := "11111111-1111-4111-8111-111111111111"
	err := s.store.CreateVideo(t.Context(), store.NewVideo{ID: id, OwnerID: owner.ID, Title: "private", Audience: "only_me", SourceSHA: make([]byte, 32), Format: "mp4"})
	if err != nil {
		t.Fatal(err)
	}
	// Match a completed transcode: only recorded MP4 renditions are served.
	if _, err = s.store.Pool().Exec(t.Context(), "UPDATE videos SET status='ready',mp4='360p',mp4_renditions=ARRAY['360p'] WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	dir, err := s.avStore.Dir("videos", id)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	for _, file := range []string{"poster.jpg", "master.m3u8", "360p_0000.ts", "360p.mp4"} {
		if err = os.WriteFile(filepath.Join(dir, file), []byte("private media fixture"), 0600); err != nil {
			t.Fatal(err)
		}
		for _, token := range []string{"", other.Token, owner.Token} {
			req, _ := http.NewRequest("GET", ts.URL+"/video/"+id+"/"+file, nil)
			if token != "" {
				req.AddCookie(&http.Cookie{Name: "media_access", Value: token})
			}
			res, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			res.Body.Close()
			want := 404
			if token == owner.Token {
				want = 200
			}
			if res.StatusCode != want {
				t.Fatalf("%s: got %d want %d", file, res.StatusCode, want)
			}
			if want == 200 && res.Header.Get("Cache-Control") != "private, no-store" {
				t.Fatal("private media cacheable")
			}
		}
	}
}

func TestWebSocketLocalSessionRevocation(t *testing.T) {
	ts, s, _ := setupFull(t, 100)
	user := register(t, ts, "socketuser")
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	sid, err := s.store.StartSession(ctx, user.ID, oidcHash("ws-local"), time.Hour, store.SessionMeta{})
	if err != nil {
		t.Fatal(err)
	}
	base := "ws" + strings.TrimPrefix(ts.URL, "http") + "/api/v1/ws?ticket="
	conn, _, err := websocket.Dial(ctx, base+s.wsTickets.issue(user.ID, sid), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	if _, err = s.store.RevokeSession(ctx, user.ID, sid); err != nil {
		t.Fatal(err)
	}
	_, _, err = conn.Read(ctx)
	if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Fatalf("not disconnected: %v", err)
	}
	for _, ticket := range []string{s.wsTickets.issue(user.ID, sid), s.wsTickets.issue(user.ID)} {
		c, res, e := websocket.Dial(ctx, base+ticket, nil)
		if c != nil {
			c.CloseNow()
		}
		if e == nil || res == nil || res.StatusCode != 401 {
			t.Fatalf("invalid session accepted: %v", e)
		}
	}
}
