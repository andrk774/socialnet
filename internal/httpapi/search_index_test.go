package httpapi

import (
	"os"
	"socialnet/internal/searchindex"
	"strconv"
	"testing"
)

// Requires an isolated PostgreSQL and Meilisearch; never point at production.
func TestSearchMeilisearch(t *testing.T) {
	endpoint := os.Getenv("TEST_MEILI_URL")
	if endpoint == "" {
		t.Skip("TEST_MEILI_URL not set")
	}
	ts, srv, _ := setupFull(t, 1000)
	client, err := searchindex.New(endpoint, os.Getenv("TEST_MEILI_KEY"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = client.Ensure(t.Context()); err != nil {
		t.Fatal(err)
	}
	srv.store.SetSearchEngine(client)
	owner := register(t, ts, "astronaut_owner")
	reader := register(t, ts, "reader")
	community := owner.req("POST", p("/communities"), map[string]any{"slug": "astronauts", "name": "Astronauts"}, 201)
	communityID := strconv.FormatInt(idOf(community), 10)
	syncIndex := func() {
		t.Helper()
		for {
			n, e := srv.store.IndexSearchBatch(t.Context(), client)
			if e != nil {
				t.Fatal(e)
			}
			if n == 0 {
				break
			}
		}
	}
	syncIndex()
	candidates, err := client.Search(t.Context(), "communities", "astronautz", 20)
	if err != nil || len(candidates) != 1 || candidates[0] != communityID {
		t.Fatalf("real typo search: %v %v", candidates, err)
	}
	if n := len(items(reader.req("GET", p("/search?type=communities&q=astronautz"), nil, 200))); n != 1 {
		t.Fatalf("HTTP typo search: %d", n)
	}
	if n := len(items(reader.req("GET", p("/search?q=astronaut"), nil, 200))); n != 1 {
		t.Fatalf("user missing: %d", n)
	}
	// Access changes take effect before the asynchronous index catches up.
	owner.req("PATCH", p("/users/me/privacy"), map[string]any{"searchable": false}, 200)
	if n := len(items(reader.req("GET", p("/search?q=astronaut"), nil, 200))); n != 0 {
		t.Fatalf("stale index exposed hidden user: %d", n)
	}
	if _, err = srv.store.Pool().Exec(t.Context(), `UPDATE communities SET hidden_at=now() WHERE id=$1`, idOf(community)); err != nil {
		t.Fatal(err)
	}
	if n := len(items(reader.req("GET", p("/search?type=communities&q=astronautz"), nil, 200))); n != 0 {
		t.Fatalf("stale index exposed hidden community: %d", n)
	}
	syncIndex()
	candidates, err = client.Search(t.Context(), "communities", "astronautz", 20)
	if err != nil || len(candidates) != 0 {
		t.Fatalf("index deletion: %v %v", candidates, err)
	}
	// An unavailable engine falls back to the existing database search.
	offline, err := searchindex.New("http://127.0.0.1:1", "isolated-test-key-20261210")
	if err != nil {
		t.Fatal(err)
	}
	srv.store.SetSearchEngine(offline)
	if n := len(items(owner.req("GET", p("/search?q=reader"), nil, 200))); n != 1 {
		t.Fatalf("database fallback: %d", n)
	}
}
