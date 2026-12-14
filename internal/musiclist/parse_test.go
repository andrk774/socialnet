package musiclist

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestLists(t *testing.T) {
	for _, c := range []struct{ format, input, artist, title string }{
		{"txt", "\uFEFFA-ha — Sky - Live", "A-ha", "Sky - Live"},
		{"csv", "\uFEFFArtist Name(s),Track Name,Playlist\r\n\"Name, Duo\",\"A \"\"Song\"\"\",List", "Name, Duo", "A \"Song\""},
		{"csv", "Исполнитель;Название\nЛуна;Ночь", "Луна", "Ночь"},
		{"json", `[{"artist":"Group","title":"Track"}]`, "Group", "Track"},
		{"json", `{"playlists":[{"name":"Travel","items":[{"track":{"artistName":"Group","trackName":"Track"}}]}]}`, "Group", "Track"},
		{"m3u8", "#EXTM3U\n#PLAYLIST:Trip\n#EXTINF:12,Луна - Ночь\nhttps://example.test/path.mp3", "Луна", "Ночь"},
		{"m3u", "folder/Name - Track.mp3", "Name", "Track"},
	} {
		rows, err := Parse(c.format, c.input)
		if err != nil || len(rows) != 1 || rows[0].Artist != c.artist || rows[0].Title != c.title {
			t.Errorf("%s: %#v %v", c.format, rows, err)
		}
	}
	items, err := Parse("json", `{"artists":["Name",{"name":"Group"}],"albums":[{"artist":"Group","album":"Release"}],"tracks":[{"artist":"A","track":"B"}]}`)
	if err != nil || len(items) != 4 || items[3].Kind != "album" || items[3].Title != "Release" {
		t.Fatal(items, err)
	}
	for format, data := range map[string]string{"csv": "x,y\nfoo,bar", "txt": strings.Repeat("A - B\n", 1001), "json": "{}", "m3u": "https://example.test/Artist - Track.mp3", "m3u8": "#EXTINF:42,Bad value\na.mp3"} {
		if _, e := Parse(format, data); e == nil {
			t.Error("accepted", format)
		}
	}
}

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestProviders(t *testing.T) {
	var calls int
	c := &http.Client{Transport: transport(func(r *http.Request) (*http.Response, error) {
		calls++
		var body string
		switch r.URL.Host {
		case "api.deezer.com":
			if r.URL.Path != "/playlist/12/tracks" {
				t.Fatal(r.URL.Path)
			}
			if r.URL.Query().Get("index") == "0" {
				body = `{"data":[{"artist":{"name":"A"},"title":"First"}],"next":"ignored","total":2}`
			} else {
				body = `{"data":[{"artist":{"name":"A"},"title":"Second"}],"total":2}`
			}
		case "api.audius.co":
			body = `{"data":[{"user":{"name":"Artist"},"title":"Title"}]}`
		default:
			t.Fatal("Unexpected provider")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}}, nil
	})}
	rows, err := readPublic(context.Background(), c, "deezer", "12")
	if err != nil || len(rows) != 2 || rows[1].Title != "Second" {
		t.Fatal(rows, err)
	}
	rows, err = readPublic(context.Background(), c, "audius", "abcd")
	if err != nil || len(rows) != 1 || rows[0].Artist != "Artist" {
		t.Fatal(rows, err)
	}
	if _, err = readPublic(context.Background(), c, "deezer", "not a number"); err == nil || calls != 3 {
		t.Fatal("bad ID requested")
	}
}
