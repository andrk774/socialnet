//go:build unix

package httpapi

import (
	"net"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"socialnet/experiments/rankpilot"
)

func TestRankPilotHTTP(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	path := filepath.Join(t.TempDir(), "rank.sock")
	l, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	worker := rankpilot.NewServer()
	go worker.Serve(l)
	defer worker.Stop()
	conn, err := s.store.EnableRankPilot(path, 100)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	viewer, author, other := register(t, ts, "pilotviewer"), register(t, ts, "pilotauthor"), register(t, ts, "pilotother")
	first := idOf(author.req("POST", p("/posts"), map[string]any{"text": "#music newest track"}, 201))
	second := idOf(other.req("POST", p("/posts"), map[string]any{"text": "other news"}, 201))
	author.req("POST", p("/posts"), map[string]any{"text": "#music private", "audience": "only_me"}, 201)
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"music"}}, 200)
	check := func() {
		t.Helper()
		page := viewer.req("GET", p("/feed?mode=recommendations&limit=2"), nil, 200)
		rows := items(page)
		if len(rows) != 2 || idOf(rows[0].(map[string]any)) != first || idOf(rows[1].(map[string]any)) != second || page["next_cursor"] != float64(first) {
			t.Fatalf("order, visibility or cursor mismatch: %v", page)
		}
	}
	check()
	for until := time.Now().Add(2 * time.Second); s.store.RankStats()["grpc"] == 0 && time.Now().Before(until); {
		time.Sleep(25 * time.Millisecond)
		check()
	}
	if s.store.RankStats()["grpc"] == 0 {
		t.Fatal("worker not reached")
	}
	worker.Stop()
	before := s.store.RankStats()["fallback"]
	check()
	if s.store.RankStats()["fallback"] <= before {
		t.Fatal("no fallback")
	}
	rec := httptest.NewRecorder()
	s.MetricsHandler().ServeHTTP(rec, httptest.NewRequest("GET", "/metrics", nil))
	for _, label := range []string{"grpc", "fallback", "local"} {
		if !strings.Contains(rec.Body.String(), `socialnet_rank_pilot_pages{result="`+label+`"}`) {
			t.Fatal("missing metric", label)
		}
	}
}
