package httpapi

import (
	"fmt"
	"net/url"
	"os"
	"slices"
	"sync"
	"testing"
	"time"
)

// Run only with a disposable, loopback test DB. Requests go to the in-process test API.
func TestLocalReadLoad(t *testing.T) {
	if os.Getenv("SOCIALNET_LOCAL_LOAD") != "1" {
		t.Skip("set SOCIALNET_LOCAL_LOAD=1 with a temporary PostgreSQL database")
	}
	db, err := url.Parse(os.Getenv("TEST_DATABASE_URL"))
	if err != nil || db.Hostname() != "127.0.0.1" || db.Query().Has("host") {
		t.Fatal("local test database required")
	}
	ts, _, _ := setupFull(t, 1000)
	t.Run("bounded-reads", func(t *testing.T) {
		const clients = 8
		const requests = 1000
		users := make([]*tuser, clients)
		for i := range users {
			users[i] = register(t, ts, fmt.Sprintf("opsload%d", i))
			users[i].http.Timeout = 5 * time.Second
			users[i].req("POST", p("/posts"), map[string]any{"text": fmt.Sprintf("local synthetic test %d", i)}, 201)
		}
		for i, u := range users {
			u.req("POST", p("/users/%d/messages", users[(i+1)%clients].ID), map[string]any{"body": "local test"}, 201)
		}
		ids := make([]int64, clients)
		for i, u := range users {
			ids[i] = int64(items(u.req("GET", p("/conversations"), nil, 200))[0].(map[string]any)["id"].(float64))
		}
		routes := []string{"/users/me", "/feed", "/notifications", "/conversations", "/calls/config", "/conversations/:id/messages"}
		type sample struct {
			path    string
			code    int
			valid   bool
			elapsed time.Duration
		}
		samples := make(chan sample, clients*requests)
		var g sync.WaitGroup
		startGate := make(chan struct{})
		for worker, u := range users {
			g.Go(func() {
				<-startGate
				for n := range requests {
					path := routes[(worker+n)%len(routes)]
					tick := time.Now()
					endpoint := p("%s", path)
					if path == "/conversations/:id/messages" {
						endpoint = p("/conversations/%d/messages", ids[worker])
					}
					code, out := u.do("GET", endpoint, u.Token, nil)
					valid := false
					switch path {
					case "/users/me":
						valid = out["id"] == float64(u.ID)
					case "/calls/config":
						_, valid = out["relay_configured"].(bool)
					case "/notifications":
						_, valid = out["unread"].(float64)
					default:
						valid = len(items(out)) > 0
					}
					samples <- sample{path, code, valid, time.Since(tick)}
				}
			})
		}
		start := time.Now()
		close(startGate)
		g.Wait()
		wall := time.Since(start)
		close(samples)
		grouped := map[string][]time.Duration{}
		failures := map[string]int{}
		for s := range samples {
			if s.code != 200 || !s.valid {
				failures[fmt.Sprintf("%s HTTP=%d valid=%t", s.path, s.code, s.valid)]++
			}
			grouped[s.path] = append(grouped[s.path], s.elapsed)
			grouped["all"] = append(grouped["all"], s.elapsed)
		}
		for _, path := range append(routes, "all") {
			v := grouped[path]
			slices.Sort(v)
			n := len(v)
			if n == 0 {
				t.Fatal("no samples")
			}
			t.Logf("%s n=%d p50=%v p95=%v p99=%v max=%v", path, n, v[(n*50+99)/100-1], v[(n*95+99)/100-1], v[(n*99+99)/100-1], v[n-1])
		}
		t.Logf("wall=%v req/s=%.2f failures=%v", wall, clients*requests/wall.Seconds(), failures)
		if len(grouped["all"]) != clients*requests || len(failures) > 0 {
			t.Fail()
		}
	})
}
