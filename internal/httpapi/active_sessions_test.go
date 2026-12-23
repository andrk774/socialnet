package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Do not call testClient.do inside a worker. A timeout there calls t.Fatal
// and removes all later measurements for that user.
func measureRequest(ctx context.Context, u *tuser, method, path string, payload any) (int, map[string]any) {
	var body io.Reader
	if payload != nil {
		bytes, err := json.Marshal(payload)
		if err != nil {
			return 0, nil
		}
		body = strings.NewReader(string(bytes))
	}
	req, err := http.NewRequestWithContext(ctx, method, u.base+path, body)
	if err != nil {
		return 0, nil
	}
	req.Header.Set("Authorization", "Bearer "+u.Token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := u.http.Do(req)
	if err != nil {
		return 0, nil
	}
	defer resp.Body.Close()
	var result map[string]any
	if json.NewDecoder(resp.Body).Decode(&result) != nil {
		return 0, nil
	}
	return resp.StatusCode, result
}

// Local performance fixture. setupFull resets public, so require a dedicated
// simulator database and never accept a server address from a caller.
func TestLocalActiveSessions(t *testing.T) {
	if os.Getenv("MANGO_SIMULATE_USERS") != "yes" {
		t.Skip("isolated capacity run only")
	}
	d, err := url.Parse(os.Getenv("TEST_DATABASE_URL"))
	if err != nil || d.Hostname() != "127.0.0.1" || d.Path != "/social_capacity_fixture" || d.RawQuery != "sslmode=disable" {
		t.Fatal("disposable simulator DB required")
	}
	for _, count := range []int{25, 50, 100, 150, 200} {
		t.Run(fmt.Sprint(count), func(t *testing.T) {
			ts, _, _ := setupFull(t, 1000)
			users := make([]*tuser, count)
			for i := range users {
				u := register(t, ts, fmt.Sprintf("simuser%d", i))
				u.http.Timeout = 5 * time.Second
				u.req("POST", p("/posts"), map[string]any{"text": fmt.Sprintf("Synthetic post %d", i)}, 201)
				users[i] = u
			}
			var disconnect atomic.Int32
			ctx, stop := context.WithCancel(t.Context())
			defer stop()
			for i, u := range users {
				u.req("POST", p("/users/%d/messages", users[(i+1)%count].ID), map[string]any{"body": "Fixture"}, 201)
				ws := wsConnect(t, ts, u)
				go func() {
					for {
						if _, _, err := ws.Read(ctx); err != nil {
							if ctx.Err() == nil {
								disconnect.Add(1)
							}
							return
						}
					}
				}()
			}
			const rounds = 12
			type point struct {
				latency time.Duration
				ok      bool
				op      string
			}
			points := make(chan point, count*rounds)
			var wg sync.WaitGroup
			begin := time.Now().Add(100 * time.Millisecond)
			for id, u := range users {
				wg.Go(func() {
					for n := range rounds {
						due := begin.Add(time.Second*time.Duration(n) + time.Second*time.Duration(id)/time.Duration(count))
						time.Sleep(time.Until(due))
						route := []string{"/feed", "/users/me", "/notifications", "/conversations", "/feed", "/send"}[(id+n)%6]
						var valid bool
						if route == "/send" {
							status, _ := measureRequest(ctx, u, "POST", p("/users/%d/messages", users[(id+1)%count].ID), map[string]any{"body": fmt.Sprintf("Fixture %d", n)})
							valid = status == 201
						} else {
							code, data := measureRequest(ctx, u, "GET", p("%s", route), nil)
							valid = code == 200
							switch route {
							case "/users/me":
								valid = valid && data["id"] == float64(u.ID)
							case "/notifications":
								_, ok := data["unread"].(float64)
								valid = valid && ok
							default:
								valid = valid && len(items(data)) > 0
							}
						}
						points <- point{time.Since(due), valid, route}
					}
				})
			}
			wg.Wait()
			elapsed := time.Since(begin)
			close(points)
			metrics := map[string][]time.Duration{}
			failures := 0
			for p := range points {
				if !p.ok {
					failures++
				}
				metrics[p.op] = append(metrics[p.op], p.latency)
				metrics["all"] = append(metrics["all"], p.latency)
			}
			for _, op := range []string{"/feed", "/users/me", "/notifications", "/conversations", "/send", "all"} {
				values := metrics[op]
				slices.Sort(values)
				n := len(values)
				if n == 0 {
					t.Fatal("missing measurements")
				}
				t.Logf("users=%d op=%s n=%d p95=%v p99=%v max=%v", count, op, n, values[(95*n+99)/100-1], values[(99*n+99)/100-1], values[n-1])
			}
			t.Logf("users=%d requests=%d seconds=%.2f invalid=%d wsDropped=%d", count, len(metrics["all"]), elapsed.Seconds(), failures, disconnect.Load())
			ordered := metrics["all"]
			if len(ordered) != count*rounds || failures > 0 || disconnect.Load() != 0 || ordered[(95*len(ordered)+99)/100-1] > 300*time.Millisecond {
				t.Fail()
			}
		})
	}
}
