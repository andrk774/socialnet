//go:build unix

package httpapi

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"testing"
	"time"

	"socialnet/experiments/rankpilot"
)

func TestLocalRankSoak(t *testing.T) {
	if os.Getenv("SOCIALNET_LOCAL_RANK_SOAK") != "1" {
		t.Skip("opt-in three minute local rank test")
	}
	u, err := url.Parse(os.Getenv("TEST_DATABASE_URL"))
	if err != nil || u == nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost" && u.Hostname() != "::1" && (u.Hostname() != "" || !filepath.IsAbs(u.Query().Get("host")))) {
		t.Fatal("dedicated local test DB required")
	}
	ts, s, _ := setupFull(t, 10000)
	path := filepath.Join(t.TempDir(), "rank.sock")
	start := func() func() {
		l, err := net.Listen("unix", path)
		if err != nil {
			t.Fatal(err)
		}
		server := rankpilot.NewServer()
		go server.Serve(l)
		t.Cleanup(server.Stop)
		return server.Stop
	}
	stop := start()
	conn, err := s.store.EnableRankPilot(path, 5)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	var users []*tuser
	for n := 0; n < 8; n++ {
		u := register(t, ts, fmt.Sprintf("testrank%d", n))
		users = append(users, u)
		for j := 0; j < 4; j++ {
			u.req("POST", p("/posts"), map[string]any{"text": fmt.Sprintf("hello %d %d", n, j)}, 201)
		}
	}
	var total int
	for phase := 0; phase < 6; phase++ {
		// A scheduled worker outage covers a complete 30s window.
		if phase == 2 {
			stop()
		}
		if phase == 3 {
			_ = start()
		}
		for _, u := range users {
			code, out := u.do("POST", p("/auth/login"), "", map[string]any{"email": u.Username + "@example.com", "password": "password-" + u.Username})
			if code != 200 {
				t.Fatal("relogin", code)
			}
			u.Token = out["access_token"].(string)
		}
		base := s.store.RankStats()
		until := time.Now().Add(30 * time.Second)
		var wg sync.WaitGroup
		var mu sync.Mutex
		var latency []time.Duration
		var bad int
		for _, u := range users {
			wg.Go(func() {
				for time.Now().Before(until) {
					before := time.Now()
					code, out := u.do("GET", p("/feed?mode=recommendations&limit=20"), u.Token, nil)
					delay := time.Since(before)
					valid := code == 200
					if valid {
						seen := map[int64]bool{}
						for _, item := range items(out) {
							seen[idOf(item.(map[string]any))] = true
						}
						valid = len(seen) == 20 && len(items(out)) == 20 && out["next_cursor"] != nil
					}
					mu.Lock()
					if !valid {
						bad++
					}
					latency = append(latency, delay)
					mu.Unlock()
					time.Sleep(90 * time.Millisecond)
				}
			})
		}
		wg.Wait()
		slices.Sort(latency)
		n := len(latency)
		if n == 0 {
			t.Fatal("empty measurement window")
		}
		total += n
		stats := s.store.RankStats()
		for k, v := range base {
			stats[k] -= v
		}
		t.Logf("window=%d calls=%d failures=%d p95=%v p99=%v paths=%v", phase, n, bad, latency[n*95/100], latency[n*99/100], stats)
		if bad != 0 || int(stats["grpc"]+stats["local"]+stats["fallback"]) != n || stats["local"] == 0 {
			t.Error("request mismatch")
		}
		if phase == 2 && (stats["grpc"] != 0 || stats["fallback"] == 0) {
			t.Error("fallback failed")
		}
		if phase != 2 && stats["grpc"] == 0 {
			t.Error("no grpc")
		}
	}
	t.Logf("total=%d", total)
}
