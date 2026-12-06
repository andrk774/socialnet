package httpapi

import (
	"fmt"
	"slices"
	"socialnet/internal/store"
	"testing"
)

func TestPlaylistOrderValidation(t *testing.T) {
	a, b := "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"
	for _, tc := range []struct {
		name string
		req  playlistOrderRequest
		ok   bool
	}{
		{"reorder", playlistOrderRequest{[]string{a, b}, []string{b, a}}, true},
		{"empty", playlistOrderRequest{[]string{}, []string{}}, true},
		{"missing snapshot", playlistOrderRequest{nil, []string{}}, false},
		{"duplicate input", playlistOrderRequest{[]string{a, a}, []string{a, a}}, false},
		{"duplicate output", playlistOrderRequest{[]string{a, b}, []string{a, a}}, false},
		{"injection", playlistOrderRequest{[]string{a}, []string{b}}, false},
		{"malformed", playlistOrderRequest{[]string{"bad"}, []string{"bad"}}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := validPlaylistOrder(&tc.req); got != tc.ok {
				t.Fatalf("got %v", got)
			}
		})
	}
}

func TestPlaylistOrderPersistenceAndConflicts(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	alice, bob := register(t, ts, "order_alice"), register(t, ts, "order_bob")
	verifyEmail(t, srv, alice, bob)
	ids := make([]string, 4)
	for n := range ids {
		ids[n] = fmt.Sprintf("00000000-0000-4000-8000-%012d", n+1)
		if err := srv.store.CreateTrack(t.Context(), store.NewTrack{ID: ids[n], Title: fmt.Sprintf("Track %d", n), Artist: "Fixture", UploaderID: alice.ID, DurationSec: 2, Size: 100, SourceSHA: make([]byte, 32)}); err != nil {
			t.Fatal(err)
		}
	}
	pl := alice.req("POST", p("/playlists"), map[string]any{"title": "Order fixture"}, 201)
	pid := int64(pl["id"].(float64))
	for _, id := range ids[:3] {
		alice.req("POST", p("/playlists/%d/tracks", pid), map[string]any{"track_id": id}, 204)
	}
	reorder := func(expected, wanted []string, want int) {
		t.Helper()
		alice.req("PATCH", p("/playlists/%d/order", pid), playlistOrderRequest{expected, wanted}, want)
	}
	assertOrder := func(want []string) {
		t.Helper()
		body := alice.req("GET", p("/playlists/%d", pid), nil, 200)
		var got []string
		for _, v := range body["tracks"].([]any) {
			got = append(got, v.(map[string]any)["id"].(string))
		}
		if !slices.Equal(got, want) {
			t.Fatalf("order=%v want=%v", got, want)
		}
	}
	original := ids[:3]
	changed := []string{ids[2], ids[0], ids[1]}
	reorder(original, changed, 204)
	assertOrder(changed)
	reorder(original, changed, 204) // Retry after a lost response is idempotent.
	reorder(original, []string{ids[1], ids[0], ids[2]}, 409)
	assertOrder(changed)
	alice.req("POST", p("/playlists/%d/tracks", pid), map[string]any{"track_id": ids[3]}, 204)
	reorder(changed, original, 409)
	assertOrder(append(slices.Clone(changed), ids[3]))
	alice.req("DELETE", p("/playlists/%d/tracks/%s", pid, ids[0]), nil, 204)
	reorder(append(slices.Clone(changed), ids[3]), ids, 409)
	current := []string{ids[2], ids[1], ids[3]}
	wanted := []string{ids[3], ids[2], ids[1]}
	reorder(current, wanted, 204)
	assertOrder(wanted)
	bob.req("PATCH", p("/playlists/%d/order", pid), playlistOrderRequest{wanted, current}, 403)
	code, _ := newClient(t, ts.URL).do("PATCH", p("/playlists/%d/order", pid), "", playlistOrderRequest{wanted, current})
	if code != 401 {
		t.Fatalf("anonymous=%d", code)
	}
	reorder(wanted, []string{ids[3], ids[2], ids[2]}, 400)
	assertOrder(wanted)
}
