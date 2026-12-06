package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestLiveHealthConfiguredPath(t *testing.T) {
	_, s, _ := setupFull(t, 1000)
	for _, status := range []int{200, 204, 401, 500} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			var requests atomic.Int32
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				requests.Add(1)
				u, p, ok := r.BasicAuth()
				if r.Method != "OPTIONS" || r.URL.Path != "/live-0/whep" || !ok || u != "socialnet" || p != "test-secret" {
					t.Errorf("unexpected health request: %s %s", r.Method, r.URL.Path)
					w.WriteHeader(500)
					return
				}
				w.WriteHeader(status)
			}))
			defer upstream.Close()
			t.Setenv("LIVE_MEDIA_URL", upstream.URL)
			t.Setenv("LIVE_MEDIA_PASSWORD", "test-secret")
			w := httptest.NewRecorder()
			s.handleLiveHealth(w, httptest.NewRequest("GET", "/api/v1/admin/live/health", nil))
			var result map[string]any
			if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if w.Code != 200 || requests.Load() != 1 || result["media_reachable"] != (status == 200 || status == 204) || result["mode"] != "server" {
				t.Fatalf("incorrect health result: %d %v", w.Code, result)
			}
			if result["note"] == "" || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("health must distinguish reachability from actual media delivery and disable caching")
			}
		})
	}
}

func TestLiveMediaProxy(t *testing.T) {
	var posts, deletes atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, p, ok := r.BasicAuth()
		if !ok || u != "socialnet" || p != "test-secret" {
			t.Error("missing service authentication")
			w.WriteHeader(401)
			return
		}
		if r.Method == "DELETE" {
			deletes.Add(1)
			w.WriteHeader(204)
			return
		}
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		if r.Method == "POST" {
			n := posts.Add(1)
			w.Header().Set("Location", fmt.Sprintf("%s/11111111-1111-4111-8111-%012d", r.URL.Path, n))
			w.WriteHeader(201)
			fmt.Fprint(w, "v=0\r\n")
			return
		}
		w.WriteHeader(404)
	}))
	defer upstream.Close()
	t.Setenv("LIVE_MEDIA_URL", upstream.URL)
	t.Setenv("LIVE_MEDIA_PASSWORD", "test-secret")
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	created := a.req("POST", p("/live"), map[string]any{"title": "Server test"}, 201)
	if created["transport"] != "server" {
		t.Fatal(created)
	}
	id := idOf(created)
	action := p("/live/%d/action", id)
	media := p("/live/%d/media", id)
	b.req("POST", media, map[string]any{"sdp": "v=0\r\n"}, 409)
	a.req("POST", action, map[string]any{"action": "start"}, 200)
	b.req("POST", media, map[string]any{"sdp": "v=0\r\n"}, 409)
	a.req("POST", media, map[string]any{"sdp": "v=0\r\n"}, 200)
	a.req("POST", media, map[string]any{"sdp": "not SDP"}, 422)
	if deletes.Load() != 0 {
		t.Fatal("invalid request disconnected publisher")
	}
	b.req("POST", action, map[string]any{"action": "join"}, 200)
	b.req("POST", media, map[string]any{"sdp": "v=0\r\n"}, 200)
	b.req("POST", action, map[string]any{"action": "end"}, 403)
	b.req("POST", action, map[string]any{"action": "leave"}, 200)
	if deletes.Load() != 1 {
		t.Fatal("leave did not disconnect viewer")
	}
	a.req("POST", action, map[string]any{"action": "end"}, 200)
	if deletes.Load() != 2 {
		t.Fatal("end did not disconnect publisher")
	}
	b.req("POST", media, map[string]any{"sdp": "v=0\r\n"}, 409)
	b.req("POST", action, map[string]any{"action": "join"}, 409)
	if err := s.cleanupLiveMedia(t.Context()); err != nil {
		t.Fatal(err)
	}
	if posts.Load() != 2 {
		t.Fatal("unexpected upstream requests")
	}
}

func TestLiveSessionLocation(t *testing.T) {
	t.Setenv("LIVE_MEDIA_URL", "http://media:8889")
	good := "/live-12/whip/11111111-1111-4111-8111-111111111111"
	for _, raw := range []string{good, "http://media:8889" + good} {
		if _, e := liveSessionPath(raw, 12); e != nil {
			t.Fatal(e)
		}
	}
	for _, raw := range []string{"https://evil.test" + good, "//evil.test" + good, strings.Replace(good, "live-12", "live-13", 1), good + "?secret=x", good + "#x", "/live-12/whip/../../admin", strings.Replace(good, "whip", "admin", 1)} {
		if _, e := liveSessionPath(raw, 12); e == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
}

func TestLiveStaleGeneration(t *testing.T) {
	t.Setenv("LIVE_MEDIA_URL", "")
	ts := setup(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	id := idOf(a.req("POST", p("/live"), map[string]any{"title": "Generation"}, 201))
	path := p("/live/%d/action", id)
	a.req("POST", path, map[string]any{"action": "start"}, 200)
	b.req("POST", path, map[string]any{"action": "join"}, 200)
	b.req("POST", path, map[string]any{"action": "join"}, 200)
	a.req("POST", path, map[string]any{"action": "offer", "user_id": b.ID, "generation": 1, "sdp": "v=0\r\n"}, 409)
	a.req("POST", path, map[string]any{"action": "offer", "user_id": b.ID, "generation": 2, "sdp": "v=0\r\n"}, 200)
	b.req("POST", path, map[string]any{"action": "answer", "generation": 1, "sdp": "v=0\r\n"}, 409)
	b.req("POST", path, map[string]any{"action": "answer", "generation": 2, "sdp": "v=0\r\n"}, 200)
	a.req("POST", path, map[string]any{"action": "end"}, 200)
	b.req("POST", path, map[string]any{"action": "answer", "generation": 2, "sdp": "v=0\r\n"}, 409)
	a.req("POST", path, map[string]any{"action": "start"}, 409)
}
