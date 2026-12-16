package store

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"io"
	"strconv"
	"sync/atomic"

	"socialnet/experiments/rankpilot"
	"socialnet/experiments/rankpilot/api"
)

type rankPilot struct {
	client                  api.RankerClient
	percent                 int
	local, remote, fallback atomic.Uint64
}

// EnableRankPilot is called once before the HTTP server starts.
func (s *Store) EnableRankPilot(socket string, percent int) (io.Closer, error) {
	if percent < 1 || percent > 100 || s.pilot != nil {
		return nil, errors.New("expected a single rank rollout between 1 and 100 percent")
	}
	c, conn, err := rankpilot.Connect(socket)
	if err != nil {
		return nil, err
	}
	s.pilot = &rankPilot{client: c, percent: percent}
	return conn, nil
}

func (s *Store) RankStats() map[string]float64 {
	p := s.pilot
	if p == nil {
		return nil
	}
	return map[string]float64{"local": float64(p.local.Load()), "grpc": float64(p.remote.Load()), "fallback": float64(p.fallback.Load())}
}

// Independently bucket accounts, not requests or feed policy variants.
func rankBucket(viewer int64) int {
	sum := sha256.Sum256([]byte("socialnet/rank-pilot/v1/" + strconv.FormatInt(viewer, 10)))
	return int(binary.BigEndian.Uint32(sum[:4]) % 100)
}

// A nil result leaves the original slice untouched for the ordinary local sort.
func (p *rankPilot) order(ctx context.Context, viewer int64, posts []Post, scores map[int64]float64, penalty int) ([]Post, error) {
	if viewer <= 0 || len(posts) < 2 || len(posts) > rankpilot.MaxPage || (penalty != 3 && penalty != 12) || rankBucket(viewer) >= p.percent {
		p.local.Add(1)
		return nil, nil
	}
	page := &api.Page{Candidates: make([]*api.Candidate, len(posts))}
	if penalty == 12 {
		page.Policy = api.Page_DIVERSE
	}
	sources := make(map[int64]uint32, len(posts))
	for i, post := range posts {
		// The worker uses input position, not the private post ID, to break ties.
		if i > 0 && posts[i-1].ID <= post.ID {
			p.local.Add(1)
			return nil, nil
		}
		key := postSource(post)
		if _, ok := sources[key]; !ok {
			sources[key] = uint32(len(sources))
		}
		page.Candidates[i] = &api.Candidate{Source: sources[key], Score: scores[post.ID]}
	}
	positions, ok, err := rankpilot.TryOrder(ctx, p.client, page)
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if err != nil || !ok {
		p.fallback.Add(1)
		return nil, nil
	}
	result := make([]Post, len(posts))
	for i, pos := range positions {
		result[i] = posts[pos]
	}
	p.remote.Add(1)
	return result, nil
}
