package lyrics

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestTitleSearchWithFullCredits(t *testing.T) {
	c := New()
	calls := 0
	c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		if calls == 1 && r.URL.Path == "/api/get" {
			return &http.Response{StatusCode: 404, Body: http.NoBody}, nil
		}
		if calls != 2 || r.URL.Path != "/api/search" || r.URL.RawQuery != "track_name=Rolls+Royce" {
			t.Fatalf("unexpected search %s", r.URL)
		}
		body := `[
     {"id":1,"trackName":"Rolls Royce","artistName":"Another","duration":142,"syncedLyrics":"[00:01]Other"},
     {"id":2,"trackName":"Rolls Royce","artistName":"Джиган, Тимати, Егор Крид","duration":142,"plainLyrics":"Plain"},
     {"id":3,"trackName":"Rolls Royce","artistName":"Geegun feat. Timati & Egor Kreed","duration":143,"syncedLyrics":"[00:02]Fixture"}
    ]`
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	})
	for _, lookup := range []func(context.Context, string, string, int) Result{c.Lookup, c.Lookup, c.Retry} {
		res := lookup(t.Context(), "Rolls Royce", "Джиган, Тимати, Егор Крид", 142)
		if res.Status != "found" || len(res.Cues) != 1 || res.Cues[0].MS != 2000 || calls != 2 {
			t.Fatalf("status %s, cues %d, calls %d", res.Status, len(res.Cues), calls)
		}
	}
}
func TestTitleSearchCreditMatching(t *testing.T) {
	for _, tt := range []struct {
		title, artist string
		want          bool
	}{
		{"Test", "Alisa & Anton", true}, {"Test (feat. Anton)", "Alisa", true},
		{"Test (live)", "Alisa & Anton", false}, {"Test", "Anton", false},
		{"Test", "Alisa & Another", false}, {"Test", "Alisa & Anton & Guest", false},
		{"Test (feat. Remix)", "Alisa", false},
	} {
		if matchCatalog(catalogSong{Track: tt.title, Artist: tt.artist}, "Test", "Антон, Алиса") != tt.want {
			t.Error(tt)
		}
	}
}
func TestManualRetryAfterMiss(t *testing.T) {
	c := New()
	calls := 0
	c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		if calls == 1 {
			return &http.Response{StatusCode: 404, Body: http.NoBody}, nil
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(fixture))}, nil
	})
	for range 2 {
		if c.Lookup(t.Context(), "Test Song", "Test Artist", 0).Status != "not_found" || calls != 1 {
			t.Fatal("miss not cached")
		}
	}
	c.next = time.Time{}
	if c.Retry(t.Context(), "Test Song", "Test Artist", 0).Status != "found" || calls != 2 {
		t.Fatal("retry served the previous miss")
	}
}
func TestNoSearchAfterCancellation(t *testing.T) {
	c := New()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	calls := 0
	c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		cancel()
		return &http.Response{StatusCode: 404, Body: http.NoBody}, nil
	})
	if c.Lookup(ctx, "Title", "Artist", 120).Status != "unavailable" || calls != 1 || len(c.cache) != 0 {
		t.Fatal("cached or repeated cancelled request")
	}
}
