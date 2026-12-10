// Package lyrics finds song text from a fixed public catalogue using track metadata.
package lyrics

import (
	"context"
	"encoding/json"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"socialnet/internal/safehttp"
)

type Result struct {
	Text      string `json:"text"`
	Status    string `json:"lookup_status,omitempty"`
	Source    string `json:"source,omitempty"`
	SourceURL string `json:"source_url,omitempty"`
}
type entry struct {
	result  Result
	expires time.Time
}
type Client struct {
	http  *http.Client
	mu    sync.Mutex
	cache map[string]entry
	next  time.Time
	busy  bool
}

func New() *Client {
	return &Client{http: safehttp.Client(4 * time.Second), cache: make(map[string]entry)}
}
func normalized(s string) string {
	return strings.ToLower(strings.Join(strings.Fields(strings.Trim(s, "\ufeff \t\r\n")), " "))
}

// Catalogues use different separators for the same complete artist credit.
// Keep every credited artist: a shared lead artist alone is not a match.
var artistSeparator = regexp.MustCompile(`\s*,\s*|\s+&\s+|\s+(?:feat\.?|ft\.?|featuring)\s+`)

func sameArtists(a, b string) bool {
	a, b = normalized(a), normalized(b)
	if a == b {
		return true
	}
	left, right := artistSeparator.Split(a, -1), artistSeparator.Split(b, -1)
	if len(left) < 2 || len(left) != len(right) {
		return false
	}
	for _, parts := range [][]string{left, right} {
		for i := range parts {
			parts[i] = strings.TrimSpace(parts[i])
			if parts[i] == "" {
				return false
			}
		}
		slices.Sort(parts)
	}
	return slices.Equal(left, right)
}

func (c *Client) Lookup(ctx context.Context, title, artist string, duration int) Result {
	title = strings.TrimSpace(strings.Trim(title, "\ufeff"))
	artist = strings.TrimSpace(strings.Trim(artist, "\ufeff"))
	if title == "" || artist == "" || utf8.RuneCountInString(title) > 300 || utf8.RuneCountInString(artist) > 300 {
		return Result{Status: "missing_metadata"}
	}
	key := normalized(title) + "\x00" + normalized(artist) + "\x00" + strconv.Itoa(duration)
	now := time.Now()
	c.mu.Lock()
	if e, ok := c.cache[key]; ok && now.Before(e.expires) {
		c.mu.Unlock()
		return e.result
	}
	if c.busy || now.Before(c.next) {
		c.mu.Unlock()
		return Result{Status: "unavailable"}
	}
	c.busy = true
	c.next = now.Add(500 * time.Millisecond)
	c.mu.Unlock()
	result, backoff := c.fetch(ctx, title, artist, duration)
	ttl := time.Hour
	if result.Status == "found" || result.Status == "instrumental" {
		ttl = 24 * time.Hour
	}
	if result.Status == "unavailable" {
		ttl = 30 * time.Second
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.busy = false
	if until := time.Now().Add(backoff); until.After(c.next) {
		c.next = until
	}
	if len(c.cache) >= 256 {
		var oldestKey string
		var oldest time.Time
		for k, e := range c.cache {
			if oldest.IsZero() || e.expires.Before(oldest) {
				oldestKey = k
				oldest = e.expires
			}
		}
		delete(c.cache, oldestKey)
	}
	c.cache[key] = entry{result: result, expires: time.Now().Add(ttl)}
	return result
}
func (c *Client) fetch(ctx context.Context, title, artist string, duration int) (Result, time.Duration) {
	unavailable := Result{Status: "unavailable"}
	q := url.Values{"track_name": {title}, "artist_name": {artist}}
	if duration > 0 && duration <= 3600 {
		q.Set("duration", strconv.Itoa(duration))
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://lrclib.net/api/get?"+q.Encode(), nil)
	if err != nil {
		return unavailable, 0
	}
	req.Header.Set("User-Agent", "SocialNet/1.0 (https://social.mangoecosystem.ru)")
	req.Header.Set("Accept", "application/json")
	res, err := c.http.Do(req)
	if err != nil {
		return unavailable, 0
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode == 404 {
		return Result{Status: "not_found"}, 0
	}
	if res.StatusCode == 429 || res.StatusCode == 503 {
		delay := time.Minute
		if seconds, e := strconv.Atoi(res.Header.Get("Retry-After")); e == nil && seconds >= 0 && seconds <= 86400 {
			delay = time.Duration(seconds) * time.Second
		} else if until, e := http.ParseTime(res.Header.Get("Retry-After")); e == nil && until.After(time.Now()) {
			delay = time.Until(until)
		}
		return unavailable, delay
	}
	if res.StatusCode != 200 {
		return unavailable, 0
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, 128*1024+1))
	if err != nil || len(body) > 128*1024 {
		return unavailable, 0
	}
	var song struct {
		ID           int64   `json:"id"`
		Track        string  `json:"trackName"`
		Artist       string  `json:"artistName"`
		Duration     float64 `json:"duration"`
		Instrumental bool    `json:"instrumental"`
		Text         string  `json:"plainLyrics"`
	}
	if json.Unmarshal(body, &song) != nil {
		return unavailable, 0
	}
	if song.ID <= 0 || normalized(song.Track) != normalized(title) || !sameArtists(song.Artist, artist) ||
		duration > 0 && math.Abs(song.Duration-float64(duration)) > 2 {
		return Result{Status: "not_found"}, 0
	}
	result := Result{Status: "found", Source: "LRCLIB", SourceURL: "https://lrclib.net"}
	if song.Instrumental {
		result.Status = "instrumental"
		return result, 0
	}
	result.Text = strings.TrimSpace(strings.ReplaceAll(song.Text, "\r\n", "\n"))
	if result.Text == "" {
		return Result{Status: "not_found"}, 0
	}
	if !utf8.ValidString(result.Text) || utf8.RuneCountInString(result.Text) > 20000 || strings.ContainsRune(result.Text, 0) {
		return unavailable, 0
	}
	return result, 0
}
