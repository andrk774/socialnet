package lyrics

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

const fixture = `{"id":1,"trackName":"Test Song","artistName":"Test Artist","duration":120,"plainLyrics":"A fictional test line\nAnother test line"}`

func TestLookupAndCache(t *testing.T) {
	c := New()
	calls := 0
	c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Scheme != "https" || r.URL.Host != "lrclib.net" || r.URL.Query().Get("duration") != "120" || r.Header.Get("User-Agent") == "" {
			t.Fatal("invalid request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(fixture))}, nil
	})
	for range 2 {
		got := c.Lookup(context.Background(), "Test Song", "Test Artist", 120)
		if got.Status != "found" || got.Source != "LRCLIB" || !strings.Contains(got.Text, "\n") {
			t.Fatalf("unexpected result: %+v", got)
		}
	}
	if calls != 1 {
		t.Fatal("cache missed")
	}
}
func TestRejectMismatchesAndInvalidResponses(t *testing.T) {
	for _, tt := range []struct {
		name, body, status string
		code               int
	}{
		{"other artist", strings.ReplaceAll(fixture, "Test Artist", "Other"), "not_found", 200},
		{"other duration", strings.ReplaceAll(fixture, ":120", ":135"), "not_found", 200},
		{"not found", "", "not_found", 404},
		{"redirect", "", "unavailable", 302},
		{"invalid", "{", "unavailable", 200},
		{"oversize", strings.Repeat("x", 128*1024+1), "unavailable", 200},
		{"instrumental", strings.ReplaceAll(fixture, `"id":1`, `"id":1,"instrumental":true`), "instrumental", 200},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c := New()
			c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
				if r.URL.Path == "/api/search" {
					return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("[]"))}, nil
				}
				return &http.Response{StatusCode: tt.code, Body: io.NopCloser(strings.NewReader(tt.body))}, nil
			})
			got := c.Lookup(context.Background(), "Test Song", "Test Artist", 120)
			if got.Status != tt.status || got.Text != "" {
				t.Fatalf("unexpected %+v", got)
			}
		})
	}
}
func TestRateLimitAndBoundedCache(t *testing.T) {
	c := New()
	calls := 0
	c.http.Transport = roundTrip(func(*http.Request) (*http.Response, error) {
		calls++
		return &http.Response{StatusCode: 429, Header: http.Header{"Retry-After": {"120"}}, Body: io.NopCloser(strings.NewReader(""))}, nil
	})
	if c.Lookup(context.Background(), "Test Song", "Test Artist", 120).Status != "unavailable" {
		t.Fatal("must report unavailable")
	}
	c.Lookup(context.Background(), "Other", "Other", 100)
	if calls != 1 || time.Until(c.next) < 119*time.Second {
		t.Fatal("Retry-After not respected")
	}
	c.next = time.Time{}
	c.cache = make(map[string]entry)
	for i := range 256 {
		c.cache[strings.Repeat("x", i)] = entry{expires: time.Now().Add(time.Hour)}
	}
	c.Lookup(context.Background(), "Another", "Artist", 100)
	if len(c.cache) > 256 || calls != 2 {
		t.Fatal("cache grew without bound")
	}
}

func TestCompleteArtistCredits(t *testing.T) {
	for _, tt := range []struct {
		requested, returned string
		match               bool
	}{
		{"MORGENSHTERN, Элджей", "MORGENSHTERN & Элджей", true},
		{"Artist A, Artist B", "artist b feat. Artist A", true},
		{"Artist A ft Artist B", "Artist A,Artist B", true},
		{"AC/DC", "ac/dc", true},
		{"Artist A, Artist B", "Artist A", false},
		{"Artist A, Artist B", "Artist A & Artist C", false},
		{"Artist A, Artist B", "Artist A & Artist B & Artist C", false},
		{"Artist A, Artist B", "Artist A & Artist A", false},
		{"Artist A,", "Artist A & ", false},
	} {
		t.Run(tt.requested+" / "+tt.returned, func(t *testing.T) {
			c := New()
			c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
				if r.URL.Path == "/api/search" {
					return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("[]"))}, nil
				}
				body := strings.ReplaceAll(fixture, "Test Artist", tt.returned)
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
			})
			got := c.Lookup(context.Background(), "Test Song", tt.requested, 120)
			if (got.Status == "found" && got.Text != "") != tt.match {
				t.Fatalf("unexpected status: %s", got.Status)
			}
		})
	}
}
