package linksafety

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestFeedChecksAndUnavailable(t *testing.T) {
	var calls atomic.Int32
	var fail atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.RawQuery != "" {
			t.Error("user URL sent to feed")
		}
		if fail.Load() {
			w.WriteHeader(503)
			return
		}
		for i := 0; i < 110; i++ {
			fmt.Fprintf(w, "https://phishing.example/%d\n", i)
		}
	}))
	defer server.Close()
	c := New()
	c.feed = server.URL
	if got := c.Check(t.Context(), "https://phishing.example/42#fragment"); got.Status != "blocked" {
		t.Fatal(got)
	}
	if got := c.Check(t.Context(), "https://clean.example/page?private=secret"); got.Status != "no_known_threats" {
		t.Fatal(got)
	}
	if calls.Load() != 1 {
		t.Fatal("feed not cached")
	}
	fail.Store(true)
	c.updated = time.Now().Add(-25 * time.Hour)
	c.attempt = time.Now().Add(-2 * time.Minute)
	if got := c.Check(t.Context(), "https://clean.example"); got.Status != "unavailable" {
		t.Fatal("stale feed used", got)
	}
	c = New()
	c.feed = server.URL
	if got := c.Check(t.Context(), "https://clean.example"); got.Status != "unavailable" {
		t.Fatal(got)
	}
	for _, raw := range []string{"javascript:alert(1)", "https://user:pass@example.com", "http://127.0.0.1/", "http://10.0.0.2/", "http://100.64.0.1/", "https://host.local/", "https://exa\nmple.com/", "https://example.com/\u202e"} {
		if _, err := Normalize(raw); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
	if _, err := Normalize("https://пример.рф/path"); err != nil {
		t.Fatal(err)
	}
}

func TestMalformedFeedCannotPass(t *testing.T) {
	for _, body := range []string{"<html>upstream error</html>", "", strings.Repeat("x", 20000)} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
		c := New()
		c.feed = server.URL
		if got := c.Check(t.Context(), "https://example.com"); got.Status != "unavailable" {
			t.Fatal(got)
		}
		server.Close()
	}
}

func TestManifestAndLiveFeed(t *testing.T) {
	if os.Getenv("TEST_LINK_FEED_LIVE") == "1" {
		c := New()
		result := c.Check(t.Context(), "https://example.com/")
		if result.Status != "no_known_threats" {
			t.Fatalf("live feed failed: %+v", result)
		}
		t.Logf("live feed loaded: %d unique addresses; example.com checked", len(c.entries))
	}
	var parts atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, ".manifest.txt") {
			fmt.Fprintln(w, "phishing-links-ACTIVE1.txt\nphishing-links-ACTIVE1.txt\nphishing-links-ACTIVE2.txt")
			return
		}
		parts.Add(1)
		for i := 0; i < 110; i++ {
			fmt.Fprintf(w, "https://phishing.example/%s/%d\n", r.URL.Path, i)
		}
	}))
	defer s.Close()
	c := New()
	c.feed = s.URL + "/test.manifest.txt"
	if result := c.Check(t.Context(), "https://example.com/"); result.Status != "no_known_threats" {
		t.Fatal(result)
	}
	if parts.Load() != 2 || len(c.entries) != 220 {
		t.Fatalf("manifest lost or duplicated parts: %d %d", parts.Load(), len(c.entries))
	}
}
