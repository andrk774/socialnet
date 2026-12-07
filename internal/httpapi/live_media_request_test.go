package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestMediaRequestEndpointIsolation(t *testing.T) {
	var externalCalls atomic.Int32
	external := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		externalCalls.Add(1)
	}))
	defer external.Close()
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, external.URL, http.StatusFound)
	}))
	defer origin.Close()
	for _, path := range []string{external.URL, "//example.org/steal", "relative"} {
		if res, err := mediaRequest(context.Background(), http.MethodGet, origin.URL, path, ""); err == nil {
			res.Body.Close()
			t.Fatalf("accepted non-local path %q", path)
		}
	}
	res, err := mediaRequest(context.Background(), http.MethodGet, origin.URL, "/live-1/whep", "")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusFound || externalCalls.Load() != 0 {
		t.Fatal("media request followed a redirect to another service")
	}
}
