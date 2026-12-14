package musiclist

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Public metadata only. Never accept provider URLs, page links, cookies or tokens.
var ErrProvider = errors.New("music service unavailable")
var serviceID = regexp.MustCompile("^[a-zA-Z0-9_-]{1,40}$")
var decimalID = regexp.MustCompile("^[0-9]{1,20}$")

func Public(ctx context.Context, source, id string) ([]Item, error) {
	ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return readPublic(ctx, client, source, strings.TrimSpace(id))
}
func readPublic(ctx context.Context, c *http.Client, source, id string) ([]Item, error) {
	kind := "track"
	var base string
	switch source {
	case "audius":
		if !serviceID.MatchString(id) {
			return nil, ErrInput
		}
		base = "https://api.audius.co/v1/playlists/" + id + "/tracks?app_name=SocialNet&limit=100&offset="
	case "deezer", "deezer-artists", "deezer-albums", "deezer-tracks":
		if !decimalID.MatchString(id) {
			return nil, ErrInput
		}
		route := "playlist/" + id + "/tracks"
		if source != "deezer" {
			part := strings.TrimPrefix(source, "deezer-")
			kind = strings.TrimSuffix(part, "s")
			route = "user/" + id + "/" + part
		}
		base = "https://api.deezer.com/" + route + "?limit=100&index="
	default:
		return nil, ErrInput
	}
	var items []Item
	for n := 0; n < 12; n++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("%s%d", base, len(items)), nil)
		if err != nil {
			return nil, ErrProvider
		}
		req.Header.Set("Accept", "application/json")
		resp, err := c.Do(req)
		if err != nil {
			return nil, ErrProvider
		}
		b, err := io.ReadAll(io.LimitReader(resp.Body, (2<<20)+1))
		if closeErr := resp.Body.Close(); closeErr != nil {
			return nil, ErrProvider
		}
		var page struct {
			Error json.RawMessage
			Next  string
			Total int
			Data  []struct {
				Name, Title  string
				Artist, User struct{ Name string }
			}
		}
		if err != nil || len(b) > 2<<20 || resp.StatusCode != 200 || json.Unmarshal(b, &page) != nil || (page.Error != nil && string(page.Error) != "null") || page.Data == nil {
			return nil, ErrProvider
		}
		if len(items)+len(page.Data) > MaxItems || page.Total > MaxItems {
			return nil, ErrInput
		}
		for _, r := range page.Data {
			artist := first(r.Artist.Name, r.User.Name)
			if kind == "artist" {
				artist = r.Name
			}
			items = append(items, Item{Kind: kind, Artist: artist, Title: r.Title})
		}
		more := page.Next != "" || page.Total > len(items) || (source == "audius" && len(page.Data) == 100)
		if !more {
			return items, Validate(items)
		}
		if len(page.Data) == 0 {
			return nil, ErrProvider
		}
	}
	return nil, ErrProvider
}
