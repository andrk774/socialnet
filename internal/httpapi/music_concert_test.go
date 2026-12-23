package httpapi

import (
	"strings"
	"testing"
	"time"

	"socialnet/internal/store"
)

func TestTrackConcert(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	uploader := register(t, ts, "concert_owner")
	reader := register(t, ts, "concert_fan")
	c := newClient(t, ts.URL)
	const id = "beef2201-0000-4000-8000-000000000001"
	const path = "/api/v1/tracks/" + id + "/concert"
	if err := s.store.CreateTrack(t.Context(), store.NewTrack{ID: id, UploaderID: uploader.ID, Title: "Song", Artist: "Band", DurationSec: 42, Size: 100, SourceSHA: []byte(id)}); err != nil {
		t.Fatal(err)
	}
	date := time.Now().UTC().AddDate(0, 1, 0).Format(time.DateOnly)
	listing := map[string]any{"date": date, "place": "в Челябинске", "venue": "Сцена"}
	request := func(method, token string, body any, want int) any {
		t.Helper()
		code, out := c.do(method, path, token, body)
		if code != want {
			t.Fatalf("%s: %d %v", method, code, out)
		}
		return out["concert"]
	}
	request("GET", "", nil, 401)
	if request("GET", reader.Token, nil, 200) != nil {
		t.Fatal("unexpected listing")
	}
	request("PUT", reader.Token, listing, 403)
	for _, day := range []string{"2000-01-01", "bad", "2077-02-30"} {
		request("PUT", uploader.Token, map[string]any{"date": day, "place": "здесь", "venue": "Сцена"}, 422)
	}
	request("PUT", uploader.Token, map[string]any{"date": date, "place": strings.Repeat("г", 81), "venue": "Сцена"}, 422)
	request("PUT", uploader.Token, listing, 200)
	if request("GET", reader.Token, nil, 200).(map[string]any)["place"] != listing["place"] {
		t.Fatal("missing city")
	}
	listing["ticket_url"] = "http://tickets.example.org"
	request("PUT", uploader.Token, listing, 422)
	const ticket = "https://tickets.example.org/tour/123"
	listing["ticket_url"] = ticket
	request("PUT", reader.Token, listing, 403)
	request("PUT", uploader.Token, listing, 200)
	for token, n := range map[string]int{reader.Token: 0, uploader.Token: 1} {
		code, out := c.do("GET", "/api/v1/music/concerts", token, nil)
		if code != 200 || len(out["items"].([]any)) != n {
			t.Fatal(code, out)
		}
		if n > 0 && out["items"].([]any)[0].(map[string]any)["ticket_url"] != ticket {
			t.Fatal(out)
		}
	}
	delete(listing, "ticket_url") // older app
	request("PUT", uploader.Token, listing, 200)
	if request("GET", reader.Token, nil, 200).(map[string]any)["ticket_url"] != ticket {
		t.Fatal("lost ticket URL")
	}
	listing["ticket_url"] = ""
	request("PUT", uploader.Token, listing, 200)
	if request("GET", reader.Token, nil, 200).(map[string]any)["ticket_url"] != "" {
		t.Fatal("ticket not cleared")
	}
	request("DELETE", reader.Token, nil, 403)
	if _, err := s.store.Pool().Exec(t.Context(), "UPDATE track_concerts SET concert_date='2000-01-01' WHERE track_id=$1", id); err != nil {
		t.Fatal(err)
	}
	if request("GET", reader.Token, nil, 200) != nil {
		t.Fatal("expired")
	}
	request("PUT", uploader.Token, listing, 200)
	request("DELETE", uploader.Token, nil, 200)
	if request("GET", reader.Token, nil, 200) != nil {
		t.Fatal("deleted")
	}
}

func TestTrackRelease(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "album_owner"), register(t, ts, "album_reader")
	c := newClient(t, ts.URL)
	ids := []string{"f15376c0-0000-4000-8000-000000000001", "f15376c0-0000-4000-8000-000000000002", "f15376c0-0000-4000-8000-000000000003"}
	path := func(id string) string { return "/api/v1/tracks/" + id + "/release" }
	for i, id := range ids {
		owner := a
		if i == 2 {
			owner = b
		}
		if err := s.store.CreateTrack(t.Context(), store.NewTrack{ID: id, UploaderID: owner.ID, Title: "Song", Artist: "Band", DurationSec: 42, Size: 100, SourceSHA: []byte(id)}); err != nil {
			t.Fatal(err)
		}
		if code, _ := c.do("PUT", path(id), owner.Token, map[string]any{"album": "Один", "position": 3 - i, "explicit": true, "adult": false}); code != 200 {
			t.Fatal(code)
		}
	}
	library, _, err := s.store.MyMusic(t.Context(), a.ID, a.ID, 1<<62, 6)
	if err != nil || len(library) != 2 || !library[0].Explicit || !library[1].Explicit {
		t.Fatalf("library explicit flags: %+v, %v", library, err)
	}
	if code, _ := c.do("PUT", path(ids[0]), b.Token, map[string]any{"album": "Чужой"}); code != 403 {
		t.Fatal(code)
	}
	if code, _ := c.do("PUT", path(ids[0]), a.Token, map[string]any{"position": 1000}); code != 422 {
		t.Fatal(code)
	}
	code, meta := c.do("GET", path(ids[0]), b.Token, nil)
	if code != 200 || meta["explicit"] != true || meta["adult"] != false {
		t.Fatal(code, meta)
	}
	code, album := c.do("GET", path(ids[0])+"?tracks=1", b.Token, nil)
	if code != 200 {
		t.Fatal(code)
	}
	items := album["items"].([]any)
	if len(items) != 2 || items[0].(map[string]any)["id"] != ids[1] {
		t.Fatal(items)
	}
	pref := "/api/v1/music/preferences/" + ids[0]
	for _, hidden := range []bool{true, false} {
		if code, _ := c.do("PUT", pref, b.Token, map[string]any{"hidden": hidden}); code != 204 {
			t.Fatal(code)
		}
		code, prefs := c.do("GET", "/api/v1/music/preferences", b.Token, nil)
		if code != 200 {
			t.Fatal(code)
		}
		hiddenIDs, _ := prefs["hidden"].([]any)
		if (len(hiddenIDs) == 1) != hidden {
			t.Fatal(prefs)
		}
	}
}

func TestConcertTicketURL(t *testing.T) {
	for _, valid := range []string{"", "https://tickets.example.org/event/1?code=foo#date", "HTTPS://t.example.ru:443/Тур"} {
		if !validTicketURL(valid) {
			t.Errorf("rejected ticket URL %q", valid)
		}
	}
	for _, invalid := range []string{"http://tickets.example.org", "javascript:alert(1)", "https://", "https://example.org@wrong.example", "https://example.org:8443", "https://example.org\\@wrong.example/", "https://127.0.0.1/", "https://example.local/", "https://example.org\n", "https://foo.example.org/\u202eabc", "https://example.org/" + strings.Repeat("x", 2048)} {
		if validTicketURL(invalid) {
			t.Errorf("accepted invalid URL %q", invalid)
		}
	}
}
