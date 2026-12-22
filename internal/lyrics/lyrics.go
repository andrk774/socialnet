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
	Cues      []Cue  `json:"cues,omitempty"`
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
var artistSeparator = regexp.MustCompile(`\s*[,;]\s*|\s+(?:&|x|×|/)\s+|\s+(?:feat\.?|ft\.?|featuring)\s+`)

func sameArtists(a, b string) bool {
	left, right := artistKeys(a, false), artistKeys(b, false)
	return len(left) > 0 && slices.Equal(left, right)
}

// Only strip an explicit trailing producer credit. Versions, guests and
// remixes are part of the recording identity, even after a producer credit.
var producerSuffix = regexp.MustCompile(`(?i)^(.+?)\s+(?:[-–—]\s+)?([(\[]?)(?:prod\.?\s+(?:by\s+)?|produced\s+by\s+)([^()\[\]]+?)([)\]]?)$`)
var versionCredit = regexp.MustCompile(`(?i)(?:^|[^\pL\pN])(?:feat|ft|featuring|remix|mix|edit|live|version|cover|remaster(?:ed)?|acoustic|instrumental|slowed|sped|radio|extended|ремикс|версия|кавер|лайв)(?:$|[^\pL\pN])`)

func withoutProducer(title string) string {
	parts := producerSuffix.FindStringSubmatch(title)
	if parts == nil || strings.TrimSpace(parts[3]) == "" || versionCredit.MatchString(parts[3]) {
		return ""
	}
	switch parts[2] + parts[4] {
	case "", "()", "[]":
	default:
		return ""
	}
	return strings.TrimSpace(parts[1])
}

func (c *Client) Lookup(ctx context.Context, title, artist string, duration int) Result {
	return c.lookup(ctx, title, artist, duration, false)
}

// Retry bypasses only a cached miss, never a provider backoff or a valid result.
func (c *Client) Retry(ctx context.Context, title, artist string, duration int) Result {
	return c.lookup(ctx, title, artist, duration, true)
}
func (c *Client) lookup(ctx context.Context, title, artist string, duration int, retry bool) Result {
	title = strings.TrimSpace(strings.Trim(title, "\ufeff"))
	artist = strings.TrimSpace(strings.Trim(artist, "\ufeff"))
	if title == "" || artist == "" || utf8.RuneCountInString(title) > 300 || utf8.RuneCountInString(artist) > 300 {
		return Result{Status: "missing_metadata"}
	}
	key := normalized(title) + "\x00" + normalized(artist) + "\x00" + strconv.Itoa(duration)
	now := time.Now()
	c.mu.Lock()
	if e, ok := c.cache[key]; ok && now.Before(e.expires) && (!retry || e.result.Status != "not_found") {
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
	result, backoff := c.fetch(ctx, title, artist, duration, false)
	// Bound lookup to two requests. Broaden only the search query, never the
	// required artist set, song version, or two-second duration tolerance.
	if result.Status == "not_found" && duration > 0 && duration <= 3600 {
		short := withoutProducer(title)
		search := short == ""
		if search {
			short = title
		}
		select {
		case <-ctx.Done():
			result = Result{Status: "unavailable"}
		case <-time.After(max(0, time.Until(now.Add(500*time.Millisecond)))):
			retryStart := time.Now()
			result, backoff = c.fetch(ctx, short, artist, duration, search)
			backoff = max(backoff, time.Until(retryStart.Add(500*time.Millisecond)))
		}
	}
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
	if ctx.Err() != nil {
		return result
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
func (c *Client) fetch(ctx context.Context, title, artist string, duration int, search bool) (Result, time.Duration) {
	unavailable := Result{Status: "unavailable"}
	q := url.Values{"track_name": {title}, "artist_name": {artist}}
	if duration > 0 && duration <= 3600 {
		q.Set("duration", strconv.Itoa(duration))
	}
	endpoint := "https://lrclib.net/api/get?"
	if search {
		endpoint = "https://lrclib.net/api/search?"
		name, _ := splitCredit(title, artist)
		q = url.Values{"track_name": {name}}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+q.Encode(), nil)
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
	limit := int64(128 * 1024)
	if search {
		limit = 1024 * 1024
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || int64(len(body)) > limit {
		return unavailable, 0
	}
	var songs []catalogSong
	if search {
		if json.Unmarshal(body, &songs) != nil || songs == nil || len(songs) > 100 {
			return unavailable, 0
		}
	} else {
		var song catalogSong
		if json.Unmarshal(body, &song) != nil {
			return unavailable, 0
		}
		songs = []catalogSong{song}
	}
	best := Result{Status: "not_found"}
	bestScore := -1.0
	for _, song := range songs {
		exact := normalized(song.Track) == normalized(title) && sameArtists(song.Artist, artist)
		if !exact && (duration <= 0 || !matchCatalog(song, title, artist)) {
			continue
		}
		current := songResult(song, duration)
		if current.Status == "not_found" {
			continue
		}
		if current.Status == "unavailable" {
			if bestScore < 0 {
				best = current
			}
			continue
		}
		score := 2 - math.Abs(song.Duration-float64(duration))
		if duration <= 0 {
			score = 0
		}
		if current.Status == "found" {
			score += 3
		}
		if len(current.Cues) > 0 {
			score += 3
		}
		if exact {
			score += .25
		}
		if score > bestScore {
			best, bestScore = current, score
		}
	}
	return best, 0
}

func songResult(song catalogSong, duration int) Result {
	if song.ID <= 0 ||
		duration > 0 && (song.Duration <= 0 || math.Abs(song.Duration-float64(duration)) > 2) {
		return Result{Status: "not_found"}
	}
	result := Result{Status: "found", Source: "LRCLIB", SourceURL: "https://lrclib.net"}
	if song.Instrumental {
		result.Status = "instrumental"
		return result
	}
	timed := strings.TrimSpace(strings.ReplaceAll(song.Synced, "\r\n", "\n"))
	if cues := Cues(timed, duration); len(cues) > 0 {
		result.Text = timed
		result.Cues = cues
		return result
	}
	result.Text = strings.TrimSpace(strings.ReplaceAll(song.Text, "\r\n", "\n"))
	if result.Text == "" {
		return Result{Status: "not_found"}
	}
	if !validText(result.Text) {
		return Result{Status: "unavailable"}
	}
	return result
}
