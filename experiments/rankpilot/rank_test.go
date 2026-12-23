package rankpilot

import (
	"context"
	"errors"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"math"
	"net"
	"path/filepath"
	"slices"
	"socialnet/experiments/rankpilot/api"
	"testing"
	"time"
)

func TestOrder(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.sock")
	l, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	server := NewServer()
	go server.Serve(l)
	defer server.Stop()
	conn, err := grpc.NewClient("unix://"+path, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	c := api.NewRankerClient(conn)
	ctx, cancel := context.WithTimeout(t.Context(), 4*time.Second)
	defer cancel()
	page := &api.Page{Candidates: []*api.Candidate{{Source: 0, Score: 20}, {Source: 0, Score: 19}, {Source: 1, Score: 10}, {Source: 2, Score: 10}}}
	if _, err = c.Order(ctx, page); err != nil {
		t.Fatal(err)
	}
	for policy, want := range map[api.Page_Policy][]uint32{api.Page_BALANCED: {0, 1, 2, 3}, api.Page_DIVERSE: {0, 2, 3, 1}} {
		page.Policy = policy
		got, remote, err := OrderOrLocal(ctx, c, page)
		if err != nil || !remote || !slices.Equal(got, want) {
			t.Fatal(got, remote, err)
		}
	}
	for _, p := range []*api.Page{{Policy: 9}, {Candidates: make([]*api.Candidate, 101)}, {Candidates: []*api.Candidate{{Source: 2}}}, {Candidates: []*api.Candidate{{Score: math.NaN()}}}} {
		if _, err := c.Order(ctx, p); status.Code(err) != codes.InvalidArgument {
			t.Errorf("invalid page accepted: %v", err)
		}
	}
	server.Stop()
	page.Policy = api.Page_DIVERSE
	got, remote, err := OrderOrLocal(ctx, c, page)
	if err != nil || remote || !slices.Equal(got, []uint32{0, 2, 3, 1}) {
		t.Fatal(got, remote, err)
	}
	cancel()
	if _, _, err := OrderOrLocal(ctx, c, page); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
}
func TestPermutation(t *testing.T) {
	for _, positions := range [][]uint32{{1}, {0, 1, 1}, {0, 2, 3}} {
		if permutation(&api.OrderResult{Positions: positions}, 3) {
			t.Error(positions)
		}
	}
}
