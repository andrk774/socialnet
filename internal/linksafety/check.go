// Package linksafety compares URLs locally with a periodically downloaded feed.
// It never visits user-supplied destinations or sends them to a third party.
package linksafety

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"

	"golang.org/x/net/idna"
)

const feedBase = "https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/phishing-links-ACTIVE/"
const FeedURL = feedBase + "phishing-links-ACTIVE.manifest.txt"
const maxFeedBytes = 32 << 20

var feedPartName = regexp.MustCompile(`^phishing-links-ACTIVE[0-9]+\.txt$`)

type Result struct {
	Status        string     `json:"status"`
	Provider      string     `json:"provider"`
	CheckedAt     time.Time  `json:"checked_at"`
	FeedUpdatedAt *time.Time `json:"feed_updated_at,omitempty"`
}
type Checker struct {
	mu      sync.Mutex
	entries map[string]bool
	updated time.Time
	attempt time.Time
	loading chan struct{}
	client  *http.Client
	feed    string
}

func New() *Checker {
	return &Checker{client: &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}, feed: FeedURL}
}

func Normalize(raw string) (string, error) {
	if len(raw) == 0 || len(raw) > 8192 || strings.ContainsAny(raw, "\\") || strings.IndexFunc(raw, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) || unicode.In(r, unicode.Cf) }) >= 0 {
		return "", errors.New("invalid address")
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", errors.New("invalid address")
	}
	host, err := idna.Lookup.ToASCII(strings.ToLower(strings.TrimSuffix(u.Hostname(), ".")))
	if err != nil || !strings.Contains(host, ".") {
		return "", errors.New("invalid host")
	}
	for _, suffix := range []string{"localhost", "local", "internal", "lan", "home", "test", "invalid"} {
		if host == suffix || strings.HasSuffix(host, "."+suffix) {
			return "", errors.New("local host")
		}
	}
	if ip := net.ParseIP(host); ip != nil {
		if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
			return "", errors.New("local address")
		}
		if v := ip.To4(); v != nil && v[0] == 100 && v[1] >= 64 && v[1] <= 127 {
			return "", errors.New("local address")
		}
	}
	port := u.Port()
	if port != "" && port != "80" && port != "443" {
		host = net.JoinHostPort(host, port)
	}
	// The same phishing resource remains a match after switching HTTP to HTTPS.
	path := u.EscapedPath()
	if path == "" {
		path = "/"
	}
	return host + path + func() string {
		if u.RawQuery != "" {
			return "?" + u.RawQuery
		}
		return ""
	}(), nil
}

func (c *Checker) Check(ctx context.Context, raw string) Result {
	result := Result{Status: "unavailable", Provider: "Phishing.Database", CheckedAt: time.Now().UTC()}
	key, err := Normalize(raw)
	if err != nil {
		result.Status = "blocked"
		return result
	}
	c.refresh(ctx)
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.entries) == 0 || time.Since(c.updated) > 24*time.Hour {
		return result
	}
	updated := c.updated
	result.FeedUpdatedAt = &updated
	result.Status = "no_known_threats"
	if c.entries[key] {
		result.Status = "blocked"
	}
	return result
}

func (c *Checker) refresh(ctx context.Context) {
	c.mu.Lock()
	if c.loading != nil {
		done := c.loading
		c.mu.Unlock()
		select {
		case <-done:
		case <-ctx.Done():
		}
		return
	}
	if (len(c.entries) > 0 && time.Since(c.updated) < time.Hour) || (!c.attempt.IsZero() && time.Since(c.attempt) < time.Minute) {
		c.mu.Unlock()
		return
	}
	c.attempt = time.Now()
	c.loading = make(chan struct{})
	c.mu.Unlock()
	entries, err := c.download(ctx)
	c.mu.Lock()
	if err == nil {
		c.entries = entries
		c.updated = time.Now().UTC()
	}
	close(c.loading)
	c.loading = nil
	c.mu.Unlock()
}

func (c *Checker) download(ctx context.Context) (map[string]bool, error) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	feeds := []string{c.feed}
	if strings.HasSuffix(c.feed, ".manifest.txt") {
		res, err := c.fetch(ctx, c.feed)
		if err != nil {
			return nil, err
		}
		body, err := io.ReadAll(io.LimitReader(res.Body, 4097))
		_ = res.Body.Close()
		if err != nil || len(body) > 4096 {
			return nil, errors.New("invalid feed manifest")
		}
		feeds = nil
		seen := map[string]bool{}
		for _, name := range strings.Fields(string(body)) {
			if !feedPartName.MatchString(name) {
				return nil, errors.New("invalid feed part")
			}
			if !seen[name] {
				feeds = append(feeds, c.feed[:strings.LastIndex(c.feed, "/")+1]+name)
				seen[name] = true
			}
		}
		if len(feeds) == 0 || len(feeds) > 16 {
			return nil, errors.New("invalid feed parts")
		}
	}
	entries := map[string]bool{}
	remaining := int64(maxFeedBytes)
	for _, feed := range feeds {
		res, err := c.fetch(ctx, feed)
		if err != nil {
			return nil, err
		}
		limited := &io.LimitedReader{R: res.Body, N: remaining + 1}
		scan := bufio.NewScanner(limited)
		scan.Buffer(make([]byte, 8192), 16384)
		for scan.Scan() {
			line := strings.TrimSpace(scan.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			key, err := Normalize(line)
			if err == nil {
				entries[key] = true
			}
		}
		_ = res.Body.Close()
		if err := scan.Err(); err != nil {
			return nil, err
		}
		if limited.N == 0 {
			return nil, errors.New("feed truncated")
		}
		remaining = limited.N - 1
	}
	if len(entries) < 100 {
		return nil, errors.New("feed empty")
	}
	return entries, nil
}

func (c *Checker) fetch(ctx context.Context, source string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, source, nil)
	if err != nil {
		return nil, err
	}
	res, err := c.client.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != 200 {
		_ = res.Body.Close()
		return nil, errors.New("feed unavailable")
	}
	return res, nil
}
