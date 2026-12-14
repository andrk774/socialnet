package lyrics

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
)

func TestProducerSuffix(t *testing.T) {
	for input, want := range map[string]string{
		"SHOW prod. LEEZEY":       "SHOW",
		"Song - Prod. by Name":    "Song",
		"Song [produced by Name]": "Song",
		"Song (Live) (prod. A)":   "Song (Live)",
		"Song (prod. A]":          "",
		"Jazz production 2025":    "",
		"Song prod. Name Remix":   "",
		"Song prod. Name (Live)":  "",
		"Song prod. Name feat. B": "",
		"Song (Remix)":            "",
		"Song feat. B":            "",
		"Prod. A":                 "",
	} {
		if got := withoutProducer(input); got != want {
			t.Errorf("%q: got %q want %q", input, got, want)
		}
	}
}

func TestProducerRetry(t *testing.T) {
	for _, tc := range []struct {
		name, artist              string
		duration, code, wantCalls int
		want                      string
	}{
		{"synced only", "MORGENSHTERN", 122, 404, 2, "found"},
		{"wrong artist", "Other", 120, 404, 2, "not_found"},
		{"wrong duration", "MORGENSHTERN", 123, 404, 2, "not_found"},
		{"absent duration", "MORGENSHTERN", 0, 404, 2, "not_found"},
		{"rate limited", "MORGENSHTERN", 120, 429, 1, "unavailable"},
		{"catalogue unavailable", "MORGENSHTERN", 120, 503, 1, "unavailable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := New()
			calls := 0
			c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
				calls++
				q := r.URL.Query()
				if q.Get("artist_name") != "MORGENSHTERN" || q.Get("duration") != "120" {
					t.Fatal(q)
				}
				if calls == 1 {
					if q.Get("track_name") != "SHOW prod. LEEZEY" {
						t.Fatal(q)
					}
					return &http.Response{StatusCode: tc.code, Body: http.NoBody}, nil
				}
				if q.Get("track_name") != "SHOW" {
					t.Fatal(q)
				}
				b, _ := json.Marshal(map[string]any{"id": 1, "trackName": "SHOW", "artistName": tc.artist, "duration": tc.duration, "syncedLyrics": "[00:02.00]Synthetic line"})
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(b)))}, nil
			})
			for range 2 {
				got := c.Lookup(context.Background(), "SHOW prod. LEEZEY", "MORGENSHTERN", 120)
				if got.Status != tc.want || calls != tc.wantCalls {
					t.Fatal(got, calls)
				}
				if tc.want == "found" {
					if got.Text != "[00:02.00]Synthetic line" || !slices.Equal(got.Cues, []Cue{{2000, "Synthetic line"}}) {
						t.Fatal(got)
					}
				} else if got.Text != "" || len(got.Cues) > 0 {
					t.Fatal(got)
				}
			}
		})
	}
}

func TestKeepExactVersionAndPlainFallback(t *testing.T) {
	for _, tc := range []struct{ timed, want string }{
		{"[00:01]Verse", "[00:01]Verse"},
		{"[00:01]Verse\nMissing timestamp", "Plain"},
		{"[00:69]Invalid", "Plain"},
		{"[04:00]Out of range", "Plain"},
	} {
		c := New()
		c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
			if r.URL.Query().Get("track_name") != "Song (prod. Name)" {
				t.Fatal("unnecessary retry")
			}
			b, _ := json.Marshal(map[string]any{"id": 2, "trackName": "Song (prod. Name)", "artistName": "Duo", "duration": 120, "syncedLyrics": tc.timed, "plainLyrics": "Plain"})
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(b)))}, nil
		})
		if got := c.Lookup(context.Background(), "Song (prod. Name)", "Duo", 120); got.Text != tc.want {
			t.Fatal(got)
		}
	}
}

func TestTimedCues(t *testing.T) {
	got := Cues("[ar:Duo]\r\n[offset:+120]\n[00:03.4][00:01.02]Chorus\n[00:02.123]Verse\n[00:02.123]Other\n[00:04]", 5)
	if !slices.Equal(got, []Cue{{900, "Chorus"}, {2003, "Verse\nOther"}, {3280, "Chorus"}, {3880, ""}}) {
		t.Fatal(got)
	}
	for _, s := range []string{"[00:01]", "[ar:Title]", "Plain", "[00:10]x\nNo time", strings.Repeat("[00:02]", 100) + strings.Repeat("X", 1100)} {
		if len(Cues(s, 120)) != 0 {
			t.Fatal("unexpected timings")
		}
	}
}

func TestProducerRequiresDuration(t *testing.T) {
	c := New()
	calls := 0
	c.http.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		calls++
		return &http.Response{StatusCode: 404, Body: http.NoBody}, nil
	})
	if got := c.Lookup(context.Background(), "Song prod. Artist", "Duo", 0); got.Status != "not_found" || calls != 1 {
		t.Fatal(got, calls)
	}
}
