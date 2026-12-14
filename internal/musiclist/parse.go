// Package musiclist reads catalogue metadata only. Never follow URLs or paths from lists.
package musiclist

import (
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode"
	"unicode/utf8"
)

const MaxItems = 1000
const MaxBytes = 512 << 10

var ErrInput = errors.New("invalid music list")

type Item struct {
	Kind     string `json:"kind"`
	Artist   string `json:"artist"`
	Title    string `json:"title,omitempty"`
	Playlist string `json:"playlist,omitempty"`
	TrackID  string `json:"track_id,omitempty"`
	Skip     bool   `json:"skip,omitempty"`
}

func Clean(s string) string { return strings.Join(strings.Fields(s), " ") }
func (i *Item) Validate() error {
	i.Artist = Clean(i.Artist)
	i.Title = Clean(i.Title)
	i.Playlist = Clean(i.Playlist)
	if i.Kind == "" {
		i.Kind = "track"
	}
	if i.Kind != "track" && i.Kind != "artist" && i.Kind != "album" {
		return ErrInput
	}
	if i.Kind == "artist" {
		i.Title = ""
	}
	if i.Kind != "track" {
		i.Playlist = ""
		i.TrackID = ""
	}
	for _, v := range []string{i.Artist, i.Title, i.Playlist} {
		if utf8.RuneCountInString(v) > 200 || strings.IndexFunc(v, unicode.IsControl) >= 0 || strings.Contains(v, "://") {
			return ErrInput
		}
	}
	if utf8.RuneCountInString(i.Playlist) > 100 || i.Artist == "" || (i.Kind != "artist" && i.Title == "") {
		return ErrInput
	}
	return nil
}
func Validate(items []Item) error {
	if len(items) == 0 || len(items) > MaxItems {
		return ErrInput
	}
	for n := range items {
		if err := items[n].Validate(); err != nil {
			return fmt.Errorf("%w: row %d", err, n+1)
		}
	}
	return nil
}

func Parse(format, raw string) ([]Item, error) {
	if len(raw) > MaxBytes || !utf8.ValidString(raw) || strings.ContainsRune(raw, '\x00') {
		return nil, ErrInput
	}
	raw = strings.TrimSpace(strings.TrimPrefix(raw, "\uFEFF"))
	var rows []Item
	var err error
	switch strings.ToLower(format) {
	case "csv":
		rows, err = readCSV(raw)
	case "json":
		rows, err = readJSON(raw)
	case "m3u", "m3u8", "txt":
		rows, err = readLines(raw, format != "txt")
	default:
		return nil, ErrInput
	}
	if err != nil {
		return nil, err
	}
	if err = Validate(rows); err != nil {
		return nil, err
	}
	return rows, nil
}
func readLines(data string, m3u bool) ([]Item, error) {
	var out []Item
	playlist := ""
	pending := false
	for n, s := range strings.Split(strings.ReplaceAll(data, "\r", ""), "\n") {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		if m3u {
			up := strings.ToUpper(s)
			switch {
			case strings.HasPrefix(up, "#PLAYLIST:"):
				playlist = strings.TrimSpace(s[10:])
				continue
			case strings.HasPrefix(up, "#EXTINF:"):
				_, caption, ok := strings.Cut(s, ",")
				if !ok {
					return nil, ErrInput
				}
				s = caption
				pending = true
			case strings.HasPrefix(s, "#"):
				continue
			case pending:
				pending = false
				continue
			default:
				if strings.Contains(s, "://") {
					return nil, fmt.Errorf("%w: row %d needs EXTINF", ErrInput, n+1)
				}
				s = strings.ReplaceAll(s, "\\", "/")
				s = s[strings.LastIndex(s, "/")+1:]
				if ix := strings.LastIndex(s, "."); ix > 0 {
					s = s[:ix]
				}
			}
		}
		var artist, title string
		for _, sep := range []string{" — ", " – ", " - "} {
			if a, t, ok := strings.Cut(s, sep); ok {
				artist = a
				title = t
				break
			}
		}
		if artist == "" || title == "" {
			return nil, fmt.Errorf("%w: row %d", ErrInput, n+1)
		}
		out = append(out, Item{Kind: "track", Artist: artist, Title: title, Playlist: playlist})
		if len(out) > MaxItems {
			return nil, ErrInput
		}
	}
	return out, nil
}

func readCSV(s string) ([]Item, error) {
	r := csv.NewReader(strings.NewReader(s))
	r.TrimLeadingSpace = true
	first, _, _ := strings.Cut(s, "\n")
	if strings.Count(first, ";") > strings.Count(first, ",") {
		r.Comma = ';'
	}
	header, err := r.Read()
	if err != nil {
		return nil, ErrInput
	}
	columns := map[string]int{}
	for i, v := range header {
		columns[strings.ToLower(Clean(v))] = i
	}
	var out []Item
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(out) >= MaxItems {
			return nil, ErrInput
		}
		field := func(keys ...string) string {
			for _, k := range keys {
				if n, ok := columns[k]; ok {
					return strings.TrimSpace(row[n])
				}
			}
			return ""
		}
		kind := strings.ToLower(field("type", "kind", "тип"))
		title := field("track name", "track", "title", "name", "название", "трек")
		if kind == "альбом" {
			kind = "album"
		}
		if kind == "исполнитель" {
			kind = "artist"
		}
		if kind == "трек" {
			kind = "track"
		}
		if kind == "album" && title == "" {
			title = field("album", "album name", "альбом")
		}
		artist := field("artist", "artist name", "artist name(s)", "artists", "исполнитель", "артист")
		if kind == "artist" && artist == "" {
			artist = title
		}
		out = append(out, Item{Kind: kind, Artist: artist, Title: title, Playlist: field("playlist", "playlist name", "плейлист")})
	}
	return out, nil
}

type record struct {
	Type       string
	Kind       string
	Title      string
	Name       string
	Artist     string
	ArtistName string
	Track      string
	TrackName  string
	Album      string
	AlbumName  string
	Playlist   string
}

func first(ss ...string) string {
	for _, s := range ss {
		if s != "" {
			return s
		}
	}
	return ""
}
func readJSON(s string) ([]Item, error) {
	// Former and current Spotify exports use track/artist and trackName/artistName.
	type playlist struct {
		Name  string
		Items []struct{ Track *record }
	}
	var data struct {
		Tracks          []record
		Playlists       []playlist
		Artists, Albums []json.RawMessage
	}
	if strings.HasPrefix(s, "[") {
		if json.Unmarshal([]byte(s), &data.Tracks) != nil {
			return nil, ErrInput
		}
	} else if json.Unmarshal([]byte(s), &data) != nil {
		return nil, ErrInput
	}
	var out []Item
	add := func(r record, kind, playlist string) {
		artist := first(r.Artist, r.ArtistName)
		title := first(r.Title, r.TrackName, r.Track, r.Name)
		if kind == "album" {
			title = first(r.Album, r.AlbumName, r.Title, r.Name)
		}
		if kind == "artist" {
			artist = first(artist, r.Name, r.Title)
		}
		out = append(out, Item{Kind: kind, Artist: artist, Title: title, Playlist: playlist})
	}
	for _, r := range data.Tracks {
		add(r, first(r.Kind, r.Type, "track"), r.Playlist)
	}
	for _, p := range data.Playlists {
		for _, v := range p.Items {
			if v.Track != nil {
				add(*v.Track, "track", p.Name)
			}
		}
	}
	for _, v := range data.Artists {
		var r record
		if json.Unmarshal(v, &r) != nil && json.Unmarshal(v, &r.Artist) != nil {
			return nil, ErrInput
		}
		add(r, "artist", "")
	}
	for _, v := range data.Albums {
		var r record
		if json.Unmarshal(v, &r) != nil {
			return nil, ErrInput
		}
		add(r, "album", "")
	}
	return out, nil
}
