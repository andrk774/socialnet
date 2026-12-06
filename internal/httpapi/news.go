package httpapi

import (
	"context"
	"encoding/xml"
	"errors"
	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/singleflight"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"socialnet/internal/safehttp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type newsPreferences struct {
	Enabled   bool     `json:"enabled"`
	Collapsed bool     `json:"collapsed"`
	Shared    bool     `json:"shared"`
	Career    bool     `json:"career"`
	Sources   []string `json:"sources"`
}
type newsItem struct {
	Title     string `json:"title"`
	URL       string `json:"url"`
	Source    string `json:"source"`
	Excerpt   string `json:"excerpt"`
	Published string `json:"published,omitempty"`
	Topic     string `json:"topic"`
}

var sharedNewsSources = []string{"https://blog.google/innovation-and-ai/technology/ai/rss/", "https://blog.github.com/feed/"}
var careerNewsSources = []string{"https://habr.com/ru/rss/hubs/career/articles/", "https://habr.com/ru/rss/hubs/itcompanies/articles/"}

func validNewsURL(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && len(raw) <= 512 && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && u.Fragment == "" && u.RawQuery == "" && (u.Port() == "" || u.Port() == "443")
}
func (s *Server) newsPrefs(ctx context.Context, user int64) (newsPreferences, error) {
	p := newsPreferences{Shared: true, Career: true, Sources: []string{}}
	e := s.store.Pool().QueryRow(ctx, "SELECT shared,career,sources,enabled,collapsed FROM news_preferences WHERE user_id=$1", user).Scan(&p.Shared, &p.Career, &p.Sources, &p.Enabled, &p.Collapsed)
	if errors.Is(e, pgx.ErrNoRows) {
		// New accounts opt in through relevant interests; existing saved choices are preserved.
		prefs, err := s.store.FeedPreferences(ctx, user)
		if err != nil {
			return p, err
		}
		for _, topic := range prefs.Topics {
			switch strings.ToLower(topic) {
			case "ии", "ai", "it", "технологии", "программирование", "карьера":
				p.Enabled = true
			}
		}
		e = nil
	}
	return p, e
}
func (s *Server) handleNewsPreferences(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	user := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		p, e := s.newsPrefs(r.Context(), user)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		writeJSON(w, 200, p)
		return
	}
	current, err := s.newsPrefs(r.Context(), user)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	p := current
	if !decodeJSON(w, r, &p) {
		return
	}
	if len(p.Sources) > 6 {
		writeError(w, 422, "validation", "Можно добавить до 6 RSS-источников")
		return
	}
	clean := []string{}
	seen := map[string]bool{}
	for _, raw := range p.Sources {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		if !validNewsURL(raw) {
			writeError(w, 422, "validation", "Укажите HTTPS-адрес RSS без пароля, параметров и фрагмента")
			return
		}
		if !seen[raw] {
			clean = append(clean, raw)
			seen[raw] = true
		}
	}
	p.Sources = clean
	_, e := s.store.Pool().Exec(r.Context(), "INSERT INTO news_preferences(user_id,shared,career,sources,enabled,collapsed) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id) DO UPDATE SET shared=excluded.shared,career=excluded.career,sources=excluded.sources,enabled=excluded.enabled,collapsed=excluded.collapsed", user, p.Shared, p.Career, p.Sources, p.Enabled, p.Collapsed)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	writeJSON(w, 200, p)
}

// Only text is retained. Feed HTML is never rendered or used to load remote images.
var newsTags = regexp.MustCompile(`<[^>]*>`)

func newsText(s string, limit int) string {
	s = strings.Join(strings.Fields(html.UnescapeString(newsTags.ReplaceAllString(s, " "))), " ")
	r := []rune(s)
	if len(r) > limit {
		return string(r[:limit]) + "…"
	}
	return s
}
func parseNews(raw []byte, source string) ([]newsItem, error) {
	var feed struct {
		XMLName xml.Name
		Channel struct {
			Title string `xml:"title"`
			Items []struct {
				Title       string `xml:"title"`
				Link        string `xml:"link"`
				Description string `xml:"description"`
				Date        string `xml:"pubDate"`
			} `xml:"item"`
		} `xml:"channel"`
		Title   string `xml:"title"`
		Entries []struct {
			Title string `xml:"title"`
			Links []struct {
				Href string `xml:"href,attr"`
				Rel  string `xml:"rel,attr"`
			} `xml:"link"`
			Summary   string `xml:"summary"`
			Content   string `xml:"content"`
			Published string `xml:"published"`
			Updated   string `xml:"updated"`
		} `xml:"entry"`
	}
	if e := xml.Unmarshal(raw, &feed); e != nil {
		return nil, e
	}
	if feed.XMLName.Local != "rss" && feed.XMLName.Local != "feed" {
		return nil, errors.New("not RSS or Atom")
	}
	out := []newsItem{}
	base, _ := url.Parse(source)
	add := func(title, link, excerpt, date, name string) {
		if strings.TrimSpace(link) == "" {
			return
		}
		u, e := url.Parse(strings.TrimSpace(link))
		if e != nil {
			return
		}
		u = base.ResolveReference(u)
		if u.Scheme != "https" && u.Scheme != "http" || u.Hostname() == "" || u.User != nil {
			return
		}
		title = newsText(title, 220)
		if title == "" {
			return
		}
		name = newsText(name, 100)
		if name == "" {
			name = base.Hostname()
		}
		published := ""
		for _, layout := range []string{time.RFC3339, time.RFC1123Z, time.RFC1123, time.RFC822Z, time.RFC822} {
			if t, e := time.Parse(layout, strings.TrimSpace(date)); e == nil {
				if !t.After(time.Now().Add(24 * time.Hour)) {
					published = t.UTC().Format(time.RFC3339)
				}
				break
			}
		}
		topic := "personal"
		for _, src := range sharedNewsSources {
			if source == src {
				topic = "tech"
			}
		}
		for _, src := range careerNewsSources {
			if source == src {
				topic = "career"
			}
		}
		out = append(out, newsItem{title, u.String(), name, newsText(excerpt, 1600), published, topic})
	}
	for _, i := range feed.Channel.Items {
		add(i.Title, i.Link, i.Description, i.Date, feed.Channel.Title)
		if len(out) >= 12 {
			break
		}
	}
	for _, i := range feed.Entries {
		link := ""
		for _, l := range i.Links {
			if l.Rel == "" || l.Rel == "alternate" {
				link = l.Href
				break
			}
		}
		if link == "" {
			continue
		}
		body := i.Summary
		if body == "" {
			body = i.Content
		}
		date := i.Published
		if date == "" {
			date = i.Updated
		}
		add(i.Title, link, body, date, feed.Title)
		if len(out) >= 12 {
			break
		}
	}
	return out, nil
}

type cachedNews struct {
	items   []newsItem
	err     error
	expires time.Time
}

var newsCache = struct {
	sync.Mutex
	entries map[string]cachedNews
}{entries: map[string]cachedNews{}}
var newsFlights singleflight.Group
var newsSlots = make(chan struct{}, 8)

func fetchNews(ctx context.Context, source string) ([]newsItem, error) {
	ch := newsFlights.DoChan(source, func() (any, error) {
		newsCache.Lock()
		c, ok := newsCache.entries[source]
		newsCache.Unlock()
		if ok && time.Now().Before(c.expires) {
			return c.items, c.err
		}
		// Shared requests have a fixed lifetime independent of an individual browser disconnect.
		fetchCtx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
		defer cancel()
		select {
		case newsSlots <- struct{}{}:
			defer func() { <-newsSlots }()
		case <-fetchCtx.Done():
			return nil, fetchCtx.Err()
		}
		client := safehttp.Client(10 * time.Second)
		defer client.CloseIdleConnections()
		items, e := func() ([]newsItem, error) {
			req, e := http.NewRequestWithContext(fetchCtx, "GET", source, nil)
			if e != nil {
				return nil, e
			}
			req.Header.Set("User-Agent", "SocialNet-News/1.0")
			req.Header.Set("Accept", "application/rss+xml, application/atom+xml, application/xml, text/xml")
			res, e := client.Do(req)
			if e != nil {
				return nil, e
			}
			defer func() { _ = res.Body.Close() }()
			if res.StatusCode != 200 {
				return nil, errors.New("source unavailable")
			}
			raw, e := io.ReadAll(io.LimitReader(res.Body, (2<<20)+1))
			if e != nil {
				return nil, e
			}
			if len(raw) > 2<<20 || !utf8.Valid(raw) {
				return nil, errors.New("feed too large or unsupported encoding")
			}
			return parseNews(raw, source)
		}()
		ttl := 10 * time.Minute
		if e != nil {
			ttl = time.Minute
		}
		newsCache.Lock()
		if len(newsCache.entries) >= 256 {
			for k := range newsCache.entries {
				delete(newsCache.entries, k)
				break
			}
		}
		newsCache.entries[source] = cachedNews{items, e, time.Now().Add(ttl)}
		newsCache.Unlock()
		return items, e
	})
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case result := <-ch:
		if result.Err != nil {
			return nil, result.Err
		}
		return result.Val.([]newsItem), nil
	}
}
func (s *Server) handleNews(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	p, e := s.newsPrefs(r.Context(), userIDFrom(r.Context()))
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if !p.Enabled {
		writeJSON(w, 200, map[string]any{"items": []newsItem{}, "failed_sources": []string{}})
		return
	}
	sources := append([]string{}, p.Sources...)
	if p.Shared {
		sources = append(sources, sharedNewsSources...)
	}
	if p.Career {
		sources = append(sources, careerNewsSources...)
	}
	type result struct {
		items  []newsItem
		source string
		err    error
	}
	ch := make(chan result, len(sources))
	unique := map[string]bool{}
	for _, source := range sources {
		if unique[source] {
			continue
		}
		unique[source] = true
		go func(src string) { items, e := fetchNews(r.Context(), src); ch <- result{items, src, e} }(source)
	}
	items := []newsItem{}
	failed := []string{}
	seen := map[string]bool{}
	for range unique {
		res := <-ch
		if res.err != nil {
			failed = append(failed, res.source)
			continue
		}
		for _, item := range res.items {
			if !seen[item.URL] {
				items = append(items, item)
				seen[item.URL] = true
			}
		}
	}
	sort.SliceStable(items, func(i, j int) bool { return items[i].Published > items[j].Published })
	if len(items) > 48 {
		items = items[:48]
	}
	writeJSON(w, 200, map[string]any{"items": items, "failed_sources": failed})
}
