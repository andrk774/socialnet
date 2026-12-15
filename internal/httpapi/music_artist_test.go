package httpapi

import (
	"fmt"
	"net/url"
	"strings"
	"testing"

	"socialnet/internal/store"
)

func TestMusicArtist(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	u := register(t, ts, "artist_reader")
	c := newClient(t, ts.URL)
	name := "Тест & Ко"
	for i := 1; i <= 55; i++ {
		artist := name
		if i%2 == 0 {
			artist = " тест & ко "
		}
		if i == 54 {
			artist = "Тест & Компания"
		}
		if i == 55 {
			artist = "Другой"
		}
		id := fmt.Sprintf("%08x-0000-4000-8000-000000000001", i)
		if err := srv.store.CreateTrack(t.Context(), store.NewTrack{ID: id, UploaderID: u.ID, Title: name, Artist: artist, DurationSec: 10, Size: 100, SourceSHA: []byte(id)}); err != nil {
			t.Fatal(err)
		}
		if i == 53 {
			if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE tracks SET removed_at=now() WHERE id=$1::uuid`, id); err != nil {
				t.Fatal(err)
			}
		}
	}
	path := "/api/v1/music/artist?name=" + url.QueryEscape(" "+name+" ")
	if code, _ := c.do("GET", path, "", nil); code != 401 {
		t.Fatalf("unauthenticated: %d", code)
	}
	code, first := c.do("GET", path, u.Token, nil)
	if code != 200 {
		t.Fatalf("artist: %d %v", code, first)
	}
	stats := first["stats"].(map[string]any)
	if stats["tracks"] != float64(52) || stats["minutes"] != float64(9) || stats["added_month"] != float64(52) || stats["listeners_month"] != nil {
		t.Fatal(stats)
	}
	items := first["items"].([]any)
	if len(items) != 50 || first["next_offset"] != float64(50) {
		t.Fatalf("first page: %d, next=%v", len(items), first["next_offset"])
	}
	code, second := c.do("GET", path+"&offset=50", u.Token, nil)
	if code != 200 || len(second["items"].([]any)) != 2 || second["next_offset"] != nil {
		t.Fatalf("last page: %d %v", code, second)
	}
	seen := map[string]bool{}
	for _, item := range append(items, second["items"].([]any)...) {
		track := item.(map[string]any)
		id := track["id"].(string)
		if seen[id] || !strings.EqualFold(strings.TrimSpace(track["artist"].(string)), name) || !track["in_my_music"].(bool) {
			t.Fatalf("wrong artist, duplicate or library state: %v", track)
		}
		seen[id] = true
	}
	for _, query := range []string{"", "name=x&offset=-1", "name=x&offset=oops", "name=x&offset=100001", "name=" + strings.Repeat("a", 257)} {
		if code, _ := c.do("GET", "/api/v1/music/artist?"+query, u.Token, nil); code != 422 {
			t.Fatalf("invalid %q: %d", query, code)
		}
	}
	code, empty := c.do("GET", "/api/v1/music/artist?name=absent", u.Token, nil)
	if code != 200 || len(empty["items"].([]any)) != 0 {
		t.Fatalf("empty: %d %v", code, empty)
	}
}
