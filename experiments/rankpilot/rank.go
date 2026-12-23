// Package rankpilot implements post-selection source diversity on a bounded page.
package rankpilot

import (
	"context"
	"math"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"socialnet/experiments/rankpilot/api"
)

const MaxPage = 100

type Server struct{ api.UnimplementedRankerServer }

func NewServer() *grpc.Server {
	s := grpc.NewServer(grpc.MaxRecvMsgSize(8192), grpc.MaxSendMsgSize(1024), grpc.MaxConcurrentStreams(32))
	api.RegisterRankerServer(s, Server{})
	return s
}

func validate(page *api.Page) error {
	if page == nil || len(page.Candidates) > MaxPage || (page.Policy != api.Page_BALANCED && page.Policy != api.Page_DIVERSE) {
		return status.Error(codes.InvalidArgument, "invalid page or policy")
	}
	for _, v := range page.Candidates {
		if v == nil || int(v.Source) >= len(page.Candidates) || math.IsNaN(v.Score) || math.IsInf(v.Score, 0) {
			return status.Error(codes.InvalidArgument, "invalid candidate")
		}
	}
	return nil
}

func (Server) Order(ctx context.Context, p *api.Page) (*api.OrderResult, error) {
	if err := validate(p); err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, status.FromContextError(err).Err()
	}
	return &api.OrderResult{Positions: local(p)}, nil
}

// Candidates arrive in descending post ID order. Select the best remaining
// candidate, keeping the earliest on ties, without sorting each suffix.
func local(p *api.Page) []uint32 {
	penalty := 3.0
	if p.Policy == api.Page_DIVERSE {
		penalty = 12
	}
	var counts [MaxPage]int
	var used [MaxPage]bool
	order := make([]uint32, 0, len(p.Candidates))
	for range p.Candidates {
		best := -1
		var maxScore float64
		for i, v := range p.Candidates {
			if used[i] {
				continue
			}
			score := v.Score - penalty*float64(counts[v.Source])
			if best < 0 || score > maxScore {
				maxScore = score
				best = i
			}
		}
		// validate bounds the page; keep the selected index explicit for safety.
		if best < 0 || best >= len(used) || best >= len(p.Candidates) {
			return order
		}
		used[best] = true // #nosec G602 -- best is explicitly checked against both array and candidate bounds above.
		counts[p.Candidates[best].Source]++
		order = append(order, uint32(best))
	}
	return order
}

func permutation(result *api.OrderResult, n int) bool {
	if result == nil || len(result.Positions) != n {
		return false
	}
	var used [MaxPage]bool
	for _, pos := range result.Positions {
		if uint64(pos) >= uint64(n) || used[pos] {
			return false
		}
		used[pos] = true
	}
	return true
}

// OrderOrLocal reports whether the remote result was used. A failed worker
// cannot add posts or drop one from the API's previously filtered selection.
func OrderOrLocal(ctx context.Context, c api.RankerClient, p *api.Page) ([]uint32, bool, error) {
	order, remote, err := TryOrder(ctx, c, p)
	if err != nil || remote {
		return order, remote, err
	}
	return local(p), false, nil
}

// TryOrder lets the caller keep its original ordering implementation on
// failure. Only cancellation of the parent request or invalid input is an error.
func TryOrder(ctx context.Context, c api.RankerClient, p *api.Page) ([]uint32, bool, error) {
	if err := validate(p); err != nil {
		return nil, false, err
	}
	if err := ctx.Err(); err != nil {
		return nil, false, err
	}
	if c != nil {
		bounded, cancel := context.WithTimeout(ctx, 15*time.Millisecond)
		defer cancel()
		r, err := c.Order(bounded, p, grpc.MaxCallRecvMsgSize(1024))
		if ctx.Err() != nil {
			return nil, false, ctx.Err()
		}
		if err == nil && permutation(r, len(p.Candidates)) {
			return r.Positions, true, nil
		}
	}
	return nil, false, nil
}
