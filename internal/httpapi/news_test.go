package httpapi

import (
	"net/http"
	"net/http/httptest"
	"socialnet/internal/safehttp"
	"strings"
	"testing"
	"time"
)

func TestNewsRSSAndAtom(t *testing.T) {
	rss := `<rss><channel><title>AI &amp; Tech</title><item><title>Hello &lt;b&gt;world&lt;/b&gt;</title><link>/story</link><description><![CDATA[<p>Text <img src="https://tracker.test/pixel"> &amp; more</p>]]></description><pubDate>Wed, 02 Dec 2026 10:00:00 +0000</pubDate></item><item><title>Bad URL</title><link>javascript:alert(1)</link></item><item><title>Missing URL</title></item></channel></rss>`
	items, e := parseNews([]byte(rss), "https://news.example.org/feed")
	if e != nil || len(items) != 1 {
		t.Fatalf("%v %v", items, e)
	}
	if items[0].URL != "https://news.example.org/story" || strings.Contains(items[0].Excerpt, "<") || items[0].Title != "Hello world" {
		t.Fatalf("%+v", items[0])
	}
	atom := `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title><entry><title>Story</title><link rel="self" href="/api"/><link rel="alternate" href="/article"/><summary>Excerpt</summary><updated>2026-12-01T12:00:00Z</updated></entry></feed>`
	items, e = parseNews([]byte(atom), "https://example.org/atom")
	if e != nil || len(items) != 1 || items[0].URL != "https://example.org/article" || items[0].Published == "" {
		t.Fatal(items, e)
	}
	for _, raw := range []string{`<html>error</html>`, `<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss><channel><title>&x;</title></channel></rss>`} {
		if _, e := parseNews([]byte(raw), "https://example.org"); e == nil {
			t.Fatal("accepted invalid feed")
		}
	}
}
func TestNewsURLAndNetworkBoundary(t *testing.T) {
	for _, raw := range []string{"http://example.org/feed", "https://user:password@example.org/feed", "https://example.org:8443/feed", "https://example.org/feed?token=secret", "https://example.org/#x", "file:///etc/passwd"} {
		if validNewsURL(raw) {
			t.Fatal(raw)
		}
	}
	if !validNewsURL("https://example.org/rss.xml") {
		t.Fatal("valid URL rejected")
	}
	local := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("SSRF reached local listener") }))
	defer local.Close()
	client := safehttp.Client(time.Second)
	defer client.CloseIdleConnections()
	if res, e := client.Get(local.URL); e == nil {
		res.Body.Close()
		t.Fatal("internal fetch accepted")
	}
}
func TestNewsPreferencesIsolation(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "news_a"), register(t, ts, "news_b")
	a.req("PUT", p("/feed/news/preferences"), map[string]any{"shared": false, "sources": []string{"https://example.org/feed", "https://example.org/feed"}}, 200)
	pref := a.req("GET", p("/feed/news/preferences"), nil, 200)
	if pref["shared"] != false || len(pref["sources"].([]any)) != 1 {
		t.Fatal(pref)
	}
	other := b.req("GET", p("/feed/news/preferences"), nil, 200)
	if other["shared"] != true || len(other["sources"].([]any)) != 0 {
		t.Fatal("preferences leaked", other)
	}
	a.req("PUT", p("/feed/news/preferences"), map[string]any{"sources": make([]string, 7)}, 422)
	a.req("POST", p("/ai/generate"), map[string]any{"kind": "news", "prompt": "summary"}, 422)
	a.req("POST", p("/ai/generate"), map[string]any{"kind": "news", "prompt": "summary", "source_text": strings.Repeat("a", 3001)}, 422)
	a.req("PUT", p("/feed/news/preferences"), map[string]any{"shared": false, "sources": []string{}}, 200)
	if got := a.req("GET", p("/feed/news"), nil, 200); len(got["items"].([]any)) != 0 {
		t.Fatal(got)
	}
}
