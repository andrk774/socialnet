package httpapi

import (
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"socialnet/internal/store"
)

func TestAuthorStudioVideoAudienceAndTrack(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bobby"), register(t, ts, "carol")
	befriend(t, a, b)
	befriend(t, a, c)
	const id = "11111111-1111-4111-8111-111111111111"
	err := s.store.CreateVideo(t.Context(), store.NewVideo{ID: id, OwnerID: a.ID, Title: "Clip", SourceSHA: make([]byte, 32), Format: "mp4"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.store.VideoReady(t.Context(), id, 10, 640, 360, []string{"360p"}, "360p"); err != nil {
		t.Fatal(err)
	}
	dir, err := s.avStore.Dir("videos", id)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	files := []string{"master.m3u8", "360p_0000.ts", "360p.mp4", "poster.jpg"}
	for _, f := range files {
		if err = os.WriteFile(filepath.Join(dir, f), []byte("test"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	check := func(token string, want int) {
		t.Helper()
		for _, f := range files {
			r, err := http.NewRequest(http.MethodGet, ts.URL+"/video/"+id+"/"+f, nil)
			if err != nil {
				t.Fatal(err)
			}
			if token != "" {
				r.AddCookie(&http.Cookie{Name: "media_access", Value: token})
			}
			res, err := http.DefaultClient.Do(r)
			if err != nil {
				t.Fatal(err)
			}
			res.Body.Close()
			if res.StatusCode != want {
				t.Fatalf("file %s: got %d, want %d", f, res.StatusCode, want)
			}
		}
	}
	check("", 200)
	v := a.req("GET", p("/videos/%s", id), nil, 200)
	revision := float64(0)
	for _, caption := range []string{"Первая строка", "Исправленная строка"} {
		body := "WEBVTT\n\n00:00.000 --> 00:01.000\n" + caption
		saved := a.req("PUT", p("/videos/%s/captions", id), map[string]any{"content": body, "revision": revision}, 200)
		a.req("PUT", p("/videos/%s/captions", id), map[string]any{"content": "WEBVTT\n", "revision": revision}, 409)
		revision = saved["revision"].(float64)
		data := a.req("GET", p("/videos/%s/experience", id), nil, 200)
		updated := data["video"].(map[string]any)
		if data["captions_revision"] != revision || data["captions"] != body || updated["mp4_url"] != v["mp4_url"] || updated["hls_url"] != v["hls_url"] {
			t.Fatal("caption replacement changed the video or did not stick")
		}
	}
	payload := map[string]any{"studio_video_guard": true, "text": "My first post", "video_ids": []string{id}, "audience": "only_me"}
	b.req("POST", p("/posts"), payload, 422)
	check("", 200)
	payload["audience"] = "list"
	payload["audience_ids"] = []int64{b.ID}
	pid := idOf(a.req("POST", p("/posts"), payload, 201))
	check("", 404)
	check(c.Token, 404)
	check(b.Token, 200)
	b.req("POST", p("/posts/%d/view", pid), nil, 204)
	c.req("GET", p("/videos/%s/experience", id), nil, 404)
	post := a.req("GET", p("/author-studio"), nil, 200)["posts"].([]any)[0].(map[string]any)
	if post["views"] != float64(1) || !reflect.DeepEqual(post["video_ids"], []any{id}) {
		t.Fatalf("studio post %v", post)
	}
	a.req("PATCH", p("/posts/%d", pid), map[string]string{"audience": "only_me"}, 200)
	check(b.Token, 404)
	check(a.Token, 200)
	a.req("PUT", p("/videos/%s/audience", id), map[string]string{"audience": "everyone"}, 200)
	check("", 404)
	a.req("DELETE", p("/posts/%d", pid), nil, 204)
	check("", 404)
	a.req("PUT", p("/videos/%s/audience", id), map[string]string{"audience": "everyone"}, 200)
	check("", 200)
}

func TestCoinPromotionPreview(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bobby")
	offer := func(u *tuser) map[string]any { return u.req("GET", p("/coin-promotion"), nil, 200) }
	unverified := offer(a)
	if _, ok := unverified["amount"]; ok {
		t.Fatal("no amount before eligibility is known")
	}
	req := func(u *tuser, v any, want int) map[string]any {
		return u.req("POST", p("/coin-promotion/preview"), map[string]any{"version": v}, want)
	}
	req(a, unverified["version"], 409)
	verifyEmail(t, s, a, b)
	before := balance(t, a)
	deal := offer(a)
	if deal["amount"] == nil || deal["demo"] != true {
		t.Fatalf("bad offer: %v", deal)
	}
	req(b, deal["version"], 409)
	req(a, demoCoinTerms(time.Now().UTC().AddDate(0, 0, -1), a.ID, true).Version, 409)
	for i := 0; i < 2; i++ {
		if got := req(a, deal["version"], 200); !reflect.DeepEqual(got, deal) {
			t.Fatalf("inconsistent preview: %v", got)
		}
	}
	if balance(t, a) != before {
		t.Fatal("demo changed real balance")
	}
	checkInvariant(t, s)
}

func TestCoinPromotionBoundary(t *testing.T) {
	at := time.Date(2026, 12, 27, 23, 59, 59, 0, time.UTC)
	first := demoCoinTerms(at, 4, true)
	second := demoCoinTerms(at.Add(time.Second), 4, true)
	if first.Version == second.Version || !first.EndsAt.Equal(second.StartsAt) {
		t.Fatal("terms did not roll over at UTC midnight")
	}
}
