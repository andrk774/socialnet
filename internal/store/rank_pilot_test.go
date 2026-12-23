package store

import (
	"context"
	"errors"
	"fmt"
	"math/rand"
	"net"
	"path/filepath"
	"reflect"
	"slices"
	"testing"
	"time"

	"socialnet/experiments/rankpilot"
	"socialnet/experiments/rankpilot/api"

	"google.golang.org/grpc"
)

type testOrder func(context.Context, *api.Page) (*api.OrderResult, error)

func (order testOrder) Order(ctx context.Context, p *api.Page, _ ...grpc.CallOption) (*api.OrderResult, error) {
	return order(ctx, p)
}

func rankFixture(n int) ([]Post, map[int64]recommendationSignal, time.Time) {
	r := rand.New(rand.NewSource(int64(n)))
	now := time.Unix(1700000000, 0)
	posts := make([]Post, n)
	signals := map[int64]recommendationSignal{}
	for i := range posts {
		id := int64(2000 - i)
		posts[i] = Post{ID: id, Author: UserCard{ID: 500 + int64(r.Intn(6))}, Text: "not for the worker", CreatedAt: now.Add(-time.Duration(r.Intn(5)) * time.Hour), LikesCount: r.Intn(10), CommentsCount: r.Intn(3), LikedByMe: i%7 == 0, Bookmarked: i%5 == 0}
		if i%3 == 0 {
			posts[i].Community = &CommunityRef{ID: 500 + int64(r.Intn(3))}
		}
		signals[id] = recommendationSignal{topics: r.Intn(3), likedTopics: r.Intn(3), familiar: i%3 == 1, seen: i%6 == 5}
	}
	return posts, signals, now
}

func TestRankCohort(t *testing.T) {
	n := 0
	for i := int64(1); i <= 100000; i++ {
		b := rankBucket(i)
		if b != rankBucket(i) || b < 0 || b >= 100 {
			t.Fatal(i, b)
		}
		if b < 5 {
			n++
		}
	}
	t.Log("5 percent bucket, synthetic accounts:", n, "of 100000")
	if n < 4600 || n > 5400 {
		t.Fatal(n)
	}
	for _, cfg := range []struct {
		socket  string
		percent int
	}{{"/a", -1}, {"/a", 101}, {"", 5}, {"127.0.0.1:9000", 5}} {
		if _, err := New(nil).EnableRankPilot(cfg.socket, cfg.percent); err == nil {
			t.Fatal(cfg)
		}
	}
	var calls int
	s := &Store{pilot: &rankPilot{percent: 5, client: testOrder(func(ctx context.Context, p *api.Page) (*api.OrderResult, error) {
		calls++
		return rankpilot.Server{}.Order(ctx, p)
	})}}
	posts, signals, now := rankFixture(3)
	for viewer := int64(0); viewer <= 1000; viewer++ {
		before := calls
		_, err := s.rankRecommendedPosts(t.Context(), viewer, slices.Clone(posts), signals, now, 3)
		if err != nil || (calls > before) != (viewer > 0 && rankBucket(viewer) < 5) {
			t.Fatalf("viewer %d: %v", viewer, err)
		}
	}
	if s.RankStats()["grpc"] != float64(calls) || s.RankStats()["local"] != float64(1001-calls) {
		t.Fatal(s.RankStats())
	}
}

func TestRankMatchesLocal(t *testing.T) {
	s := &Store{pilot: &rankPilot{percent: 100, client: testOrder(func(ctx context.Context, p *api.Page) (*api.OrderResult, error) {
		for _, c := range p.Candidates {
			if c.Source >= uint32(len(p.Candidates)) {
				t.Fatal("non-local source")
			}
		}
		return rankpilot.Server{}.Order(ctx, p)
	})}}
	for _, penalty := range []int{3, 12} {
		for n := 2; n <= 100; n++ {
			posts, signals, now := rankFixture(n)
			// Include perfect score ties and identical numeric IDs across source types.
			posts[1] = posts[0]
			posts[1].ID--
			signals[posts[1].ID] = signals[posts[0].ID]
			want, err := New(nil).rankRecommendedPosts(t.Context(), 1, slices.Clone(posts), signals, now, penalty)
			if err != nil {
				t.Fatal(err)
			}
			got, err := s.rankRecommendedPosts(t.Context(), 1, posts, signals, now, penalty)
			if err != nil || !reflect.DeepEqual(got, want) {
				t.Fatalf("mismatch: penalty %d, size %d, err %v", penalty, n, err)
			}
		}
	}
	if s.RankStats()["grpc"] != 198 {
		t.Fatal(s.RankStats())
	}
}

func TestRankFailureUsesOriginalOrder(t *testing.T) {
	posts, signals, now := rankFixture(5)
	want, _ := New(nil).rankRecommendedPosts(t.Context(), 1, slices.Clone(posts), signals, now, 12)
	for name, c := range map[string]testOrder{
		"error": func(context.Context, *api.Page) (*api.OrderResult, error) { return nil, errors.New("down") },
		"duplicate": func(context.Context, *api.Page) (*api.OrderResult, error) {
			return &api.OrderResult{Positions: []uint32{1, 1, 2, 3, 4}}, nil
		},
		"missing": func(context.Context, *api.Page) (*api.OrderResult, error) {
			return &api.OrderResult{Positions: []uint32{0}}, nil
		},
		"timeout": func(ctx context.Context, _ *api.Page) (*api.OrderResult, error) {
			deadline, ok := ctx.Deadline()
			if !ok || time.Until(deadline) > 15*time.Millisecond {
				t.Fatal("missing deadline")
			}
			<-ctx.Done()
			return nil, ctx.Err()
		},
	} {
		s := &Store{pilot: &rankPilot{percent: 100, client: c}}
		got, err := s.rankRecommendedPosts(t.Context(), 1, slices.Clone(posts), signals, now, 12)
		if err != nil || !reflect.DeepEqual(got, want) || s.RankStats()["fallback"] != 1 {
			t.Fatal(name, err, s.RankStats())
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	s := &Store{pilot: &rankPilot{percent: 100, client: testOrder(func(context.Context, *api.Page) (*api.OrderResult, error) { cancel(); return nil, ctx.Err() })}}
	if _, err := s.rankRecommendedPosts(ctx, 1, posts, signals, now, 3); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
}

func startRankTest(tb testing.TB, path string) func() {
	tb.Helper()
	l, err := net.Listen("unix", path)
	if err != nil {
		tb.Fatal(err)
	}
	server := rankpilot.NewServer()
	go server.Serve(l)
	tb.Cleanup(server.Stop)
	return server.Stop
}

func TestRankSocketRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rank.sock")
	stop := startRankTest(t, path)
	s := New(nil)
	conn, err := s.EnableRankPilot(path, 100)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	posts, signals, now := rankFixture(20)
	want, _ := New(nil).rankRecommendedPosts(t.Context(), 1, slices.Clone(posts), signals, now, 3)
	run := func() {
		got, err := s.rankRecommendedPosts(t.Context(), 1, slices.Clone(posts), signals, now, 3)
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Fatal("page mismatch", err)
		}
	}
	waitRemote := func() {
		until := time.Now().Add(5 * time.Second)
		before := s.RankStats()["grpc"]
		for time.Now().Before(until) {
			run()
			if s.RankStats()["grpc"] > before {
				return
			}
			time.Sleep(25 * time.Millisecond)
		}
		t.Fatal("did not reconnect", s.RankStats())
	}
	waitRemote()
	stop()
	before := s.RankStats()["fallback"]
	run()
	if s.RankStats()["fallback"] <= before {
		t.Fatal(s.RankStats())
	}
	startRankTest(t, path)
	waitRemote()
	t.Log(s.RankStats())
}

func BenchmarkRankPage(b *testing.B) {
	path := filepath.Join(b.TempDir(), "r.sock")
	startRankTest(b, path)
	worker := New(nil)
	conn, err := worker.EnableRankPilot(path, 100)
	if err != nil {
		b.Fatal(err)
	}
	defer conn.Close()
	for _, n := range []int{10, 20, 50, 100} {
		posts, signals, now := rankFixture(n)
		for label, s := range map[string]*Store{"local": New(nil), "unix": worker} {
			b.Run(fmt.Sprintf("%d/%s", n, label), func(b *testing.B) {
				for b.Loop() {
					if _, err := s.rankRecommendedPosts(b.Context(), 1, slices.Clone(posts), signals, now, 3); err != nil {
						b.Fatal(err)
					}
				}
			})
		}
	}
}
