package httpapi

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"socialnet/internal/store"
)

func TestDigestPreferencesAndTemplate(t *testing.T) {
	for _, v := range []store.DigestPrefs{
		{Frequency: "hourly"}, {Frequency: "weekly", Categories: []string{"ads"}},
	} {
		if validateDigestPrefs(&v) {
			t.Fatalf("invalid options %v", v)
		}
	}
	prefs := store.DigestPrefs{Frequency: "weekly", Categories: []string{"posts", "people", "posts"}}
	if !validateDigestPrefs(&prefs) || !slices.Equal(prefs.Categories, []string{"people", "posts"}) {
		t.Fatal(prefs)
	}
	m, err := digestMessage("https://app.test/", "sample", store.DigestCandidate{DigestPrefs: prefs}, []store.DigestCard{
		{Title: "<script>test</script> https://example.net", Detail: "12.10.2030 · Центр", Path: "/p/1"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(m.HTML, "<script>") || strings.Contains(m.HTML, "example.net") || strings.Contains(m.Body, "example.net") {
		t.Fatal("unescaped content")
	}
	for _, v := range []string{"https://app.test/p/1", "https://app.test/settings?tab=notifications", "12.10.2030", "https://app.test/api/v1/mail/unsubscribe/sample"} {
		if !strings.Contains(m.Body, v) || !strings.Contains(m.HTML, v) {
			t.Fatal("missing field:", v)
		}
	}
}

// setupFull injects mailer.Memory. Only the disposable local handler receives
// form requests; the generated example domain is never contacted.
func TestDigestOptInAndOneClick(t *testing.T) {
	ts, s, box := setupFull(t, 1000)
	a, b, c := register(t, ts, "digestreader"), register(t, ts, "digestauthor"), register(t, ts, "digestfriend")
	ctx := t.Context()
	if err := s.store.MarkEmailVerified(ctx, a.ID); err != nil {
		t.Fatal(err)
	}
	path := p("/users/me/notification-settings")
	settings := func() map[string]any { return a.req("GET", path, nil, 200)["settings"].(map[string]any) }
	initial := settings()["digest"].(map[string]any)
	if initial["frequency"] != "daily" || len(initial["categories"].([]any)) != 0 {
		t.Fatal(initial)
	}
	a.req("PUT", path, map[string]any{"digest": map[string]any{"frequency": "hourly"}}, 422)
	b.req("POST", p("/posts"), map[string]any{"text": "public-post"}, 201)
	b.req("POST", p("/posts"), map[string]any{"text": "secret-post", "audience": "only_me"}, 201)
	b.req("POST", p("/posts"), map[string]any{"text": "hiddenword"}, 201)
	a.req("PUT", p("/feed/preferences"), map[string]any{"hidden_words": []string{"hiddenword"}}, 200)
	if _, err := s.store.CreateCommunity(ctx, b.ID, "digestgroup", "Mountain club", "", "open", nil); err != nil {
		t.Fatal(err)
	}
	const track = "bf104365-0000-4000-8000-000000000001"
	if err := s.store.CreateTrack(ctx, store.NewTrack{ID: track, UploaderID: b.ID, Title: "Bright Song", Artist: "Northern", DurationSec: 45, Size: 100, SourceSHA: []byte(track)}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.store.Pool().Exec(ctx, `INSERT INTO music_artist_subscriptions(user_id,artist) VALUES ($1,'northern')`, a.ID); err != nil {
		t.Fatal(err)
	}
	b.req("PUT", p("/tracks/%s/concert", track), map[string]any{"date": time.Now().UTC().AddDate(0, 0, 3).Format(time.DateOnly), "place": "Пермь", "venue": "Сцена"}, 200)
	befriend(t, a, b)
	befriend(t, b, c)
	id := idOf(a.req("POST", p("/posts"), map[string]any{"text": "my own post"}, 201))
	b.req("POST", p("/posts/%d/like", id), map[string]any{}, 200)
	run := func(want int) {
		t.Helper()
		if got, err := s.RunDigest(ctx); err != nil || got != want {
			t.Fatalf("RunDigest got %d want %d: %v", got, want, err)
		}
	}
	run(0)
	next := map[string]any{"frequency": "weekly", "categories": []string{"posts", "people", "communities", "reactions", "releases", "concerts"}}
	a.req("PUT", path, map[string]any{"email_digest": true, "push_enabled": true, "digest": next}, 200)
	// A client predating category management should not wipe prior choices.
	a.req("PUT", path, map[string]any{"email_digest": true, "push_enabled": true}, 200)
	run(1)
	msg := waitMail(t, box, "digestreader@example.com", "подборка недели")
	for _, word := range []string{"public-post", "digestfriend", "Mountain club", "Bright Song", "Сцена", "Реакции"} {
		if !strings.Contains(msg.HTML, word) || !strings.Contains(msg.Body, word) {
			t.Fatalf("missing %s: %s", word, msg.Body)
		}
	}
	for _, secret := range []string{"secret-post", "my own post", "hiddenword"} {
		if strings.Contains(msg.Body, secret) {
			t.Fatalf("private content: %s", secret)
		}
	}
	if _, err := s.store.Pool().Exec(ctx, `UPDATE users SET last_digest_at=now()-interval '2 days' WHERE id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	run(0)
	link, err := url.Parse(msg.UnsubscribeURL)
	if err != nil {
		t.Fatal(err)
	}
	submit := func(method, body string, expected int) {
		t.Helper()
		req, err := http.NewRequestWithContext(ctx, method, ts.URL+link.Path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		resp, err := ts.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		if resp.StatusCode != expected {
			t.Fatalf("unsubscribe %s got %d", method, resp.StatusCode)
		}
	}
	submit("GET", "", 200)
	submit("POST", "", 400)
	if settings()["email_digest"] != true {
		t.Fatal("mail scanner unsubscribed recipient")
	}
	submit("POST", "List-Unsubscribe=One-Click", 200)
	submit("POST", "List-Unsubscribe=One-Click", 200)
	off := settings()
	if off["email_digest"] != false || off["push_enabled"] != true || len(off["digest"].(map[string]any)["categories"].([]any)) > 0 {
		t.Fatal(off)
	}
	a.req("PUT", path, map[string]any{"email_digest": true, "digest": next}, 200)
	submit("POST", "List-Unsubscribe=One-Click", 200)
	if settings()["email_digest"] != true {
		t.Fatal("old URL disabled new opt-in")
	}
}
