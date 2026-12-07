package httpapi

import (
	"socialnet/internal/store"
	"testing"
)

func TestPolishVideoSearchAndSavedPrivacy(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	author, viewer := register(t, ts, "polish_author"), register(t, ts, "polish_viewer")
	video := func(audience string) string {
		t.Helper()
		var id string
		err := s.store.Pool().QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience,mp4) VALUES($1,'orchid film','ready',30,'\x00',$2,'360p') RETURNING id::text`, author.ID, audience).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	first, second, private := video("everyone"), video("everyone"), video("only_me")
	author.req("POST", p("/posts"), map[string]any{"text": "orchid #музыка", "video_ids": []string{first, second}}, 201)
	author.req("POST", p("/posts"), map[string]any{"text": "orchid private", "video_ids": []string{private}}, 201)
	author.req("POST", p("/posts"), map[string]any{"text": "orchid secret", "audience": "only_me"}, 201)
	video("everyone") // Unpublished video must not enter global discovery.
	for _, kind := range []string{"posts", "clips"} {
		if got := len(items(viewer.req("GET", p("/search?type=%s&q=orchid", kind), nil, 200))); got != map[string]int{"posts": 2, "clips": 1}[kind] {
			t.Fatalf("%s: %d", kind, got)
		}
	}
	if got := len(items(viewer.req("GET", p("/search?type=videos&q=orchid"), nil, 200))); got != 2 {
		t.Fatalf("video search: %d", got)
	}
	viewer.req("PUT", p("/videos/%s/saved", private), nil, 404)
	viewer.req("PUT", p("/videos/%s/saved", first), nil, 204)
	viewer.req("PUT", p("/videos/%s/saved", first), nil, 204)
	if viewer.req("GET", p("/videos/%s/saved", first), nil, 200)["saved"] != true {
		t.Fatal("not saved")
	}
	page := viewer.req("GET", p("/video-feed?mode=saved"), nil, 200)
	list := items(page)
	if len(list) != 1 || len(list[0].(map[string]any)["videos"].([]any)) != 1 {
		t.Fatalf("unselected video leaked into saved: %v", page)
	}
	if len(items(author.req("GET", p("/video-feed?mode=saved"), nil, 200))) != 0 {
		t.Fatal("saved list leaked")
	}
	viewer.req("DELETE", p("/videos/%s/saved", first), nil, 204)
	if len(items(viewer.req("GET", p("/video-feed?mode=saved"), nil, 200))) != 0 {
		t.Fatal("saved item not removed")
	}
	viewer.req("GET", p("/video-feed?mode=bad"), nil, 422)
	author.req("POST", p("/users/%d/block", viewer.ID), nil, 204)
	if len(items(viewer.req("GET", p("/video-feed"), nil, 200))) != 0 {
		t.Fatal("blocked author's video leaked")
	}
}

func TestPolishNewsOptInAndCollapse(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "polish_news"), register(t, ts, "polish_other")
	if a.req("GET", p("/feed/news/preferences"), nil, 200)["enabled"] != false {
		t.Fatal("news enabled without interest")
	}
	a.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"технологии"}}, 200)
	if a.req("GET", p("/feed/news/preferences"), nil, 200)["enabled"] != true {
		t.Fatal("matching interest ignored")
	}
	a.req("PUT", p("/feed/news/preferences"), map[string]any{"enabled": true, "collapsed": true}, 200)
	got := a.req("GET", p("/feed/news/preferences"), nil, 200)
	if got["collapsed"] != true || got["enabled"] != true {
		t.Fatal(got)
	}
	if b.req("GET", p("/feed/news/preferences"), nil, 200)["collapsed"] != false {
		t.Fatal("preferences leaked")
	}
	a.req("PUT", p("/feed/news/preferences"), map[string]any{"enabled": false}, 200)
	a.req("PUT", p("/feed/news/preferences"), map[string]any{"shared": false}, 200)
	if a.req("GET", p("/feed/news/preferences"), nil, 200)["enabled"] != false {
		t.Fatal("explicit opt-out lost on old client update")
	}
	b.req("POST", p("/posts"), map[string]any{"text": "public welcome"}, 201)
	if len(items(a.req("GET", p("/feed?mode=interests"), nil, 200))) != 0 {
		t.Fatal("interest matching not applied")
	}
	a.req("PUT", p("/feed/preferences"), map[string]any{}, 200)
	if len(items(a.req("GET", p("/feed?mode=interests"), nil, 200))) != 1 {
		t.Fatal("new account discovery empty")
	}
	if a.req("GET", p("/feed/preferences"), nil, 200)["onboarding_done"] != true {
		t.Fatal("onboarding not persisted")
	}
}

func TestPolishNotificationOwnership(t *testing.T) {
	ts := setup(t, 1000)
	a, b, c := register(t, ts, "notice_a"), register(t, ts, "notice_b"), register(t, ts, "notice_c")
	b.req("POST", p("/users/%d/friend", a.ID), nil, 200)
	id := idOf(items(a.req("GET", p("/notifications"), nil, 200))[0].(map[string]any))
	c.req("POST", p("/notifications/%d/mute", id), nil, 404)
	c.req("DELETE", p("/notifications/%d", id), nil, 204)
	if len(items(a.req("GET", p("/notifications"), nil, 200))) != 1 {
		t.Fatal("other user's notification removed")
	}
	a.req("POST", p("/notifications/%d/mute", id), nil, 204)
	settings := a.req("GET", p("/users/me/notification-settings"), nil, 200)["settings"].(map[string]any)
	if len(settings["muted_types"].([]any)) != 1 {
		t.Fatal("mute not persisted")
	}
	a.req("DELETE", p("/notifications/%d", id), nil, 204)
	if len(items(a.req("GET", p("/notifications"), nil, 200))) != 0 {
		t.Fatal("notification remains")
	}
}

func TestPolishVerificationReview(t *testing.T) {
	_, admin, a, b, _ := setupWallet(t)
	request := map[string]any{"category": "creator", "evidence_url": "https://example.org/about", "statement": "This public source contains a link to my SocialNet profile."}
	a.req("PUT", p("/users/me/verification"), request, 204)
	a.req("PUT", p("/users/me/verification"), request, 409)
	if b.req("GET", p("/users/me/verification"), nil, 200)["status"] != "none" {
		t.Fatal("private request leaked")
	}
	a.req("GET", p("/admin/verifications"), nil, 403)
	a.req("PUT", p("/admin/verifications/%d", a.ID), map[string]any{"status": "approved", "reason": "Proof checked"}, 403)
	if len(items(admin.req("GET", p("/admin/verifications"), nil, 200))) != 1 {
		t.Fatal("queue missing request")
	}
	admin.req("PUT", p("/admin/verifications/%d", a.ID), map[string]any{"status": "approved", "reason": "Independent public proof checked"}, 204)
	check := func(want bool) {
		t.Helper()
		label := items(b.req("GET", p("/account-labels?ids=%d", a.ID), nil, 200))[0].(map[string]any)
		if label["verified"] != want || label["kind"] != "" {
			t.Fatal(label)
		}
	}
	check(true)
	admin.req("PUT", p("/admin/verifications/%d", a.ID), map[string]any{"status": "approved", "reason": "Repeated decision"}, 409)
	admin.req("PUT", p("/admin/verifications/%d", a.ID), map[string]any{"status": "revoked", "reason": "Public proof no longer valid"}, 204)
	check(false)
	a.req("PUT", p("/users/me/verification"), request, 409)
	admin.req("PUT", p("/users/me/verification"), request, 204)
	admin.req("PUT", p("/admin/verifications/%d", admin.ID), map[string]any{"status": "approved", "reason": "Cannot review myself"}, 403)
}

func TestPolishCommunityAppearance(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "cover_owner"), register(t, ts, "cover_viewer")
	c := a.req("POST", p("/communities"), map[string]any{"name": "Polish Club", "slug": "polish_club", "visibility": "open"}, 201)
	id := idOf(c)
	image, err := s.store.CreateMedia(t.Context(), a.ID, "image/png", 10, 10, 100)
	if err != nil {
		t.Fatal(err)
	}
	foreign, err := s.store.CreateMedia(t.Context(), b.ID, "image/png", 10, 10, 100)
	if err != nil {
		t.Fatal(err)
	}
	b.req("PUT", p("/communities/%d/appearance", id), map[string]any{"kind": "cover", "media_id": image}, 403)
	a.req("PUT", p("/communities/%d/appearance", id), map[string]any{"kind": "cover", "media_id": foreign}, 422)
	a.req("PUT", p("/communities/%d/appearance", id), map[string]any{"kind": "cover", "media_id": image}, 204)
	if b.req("GET", p("/communities/by-slug/polish_club"), nil, 200)["cover_url"] == nil {
		t.Fatal("cover not exposed")
	}
	allowed, err := s.store.MediaAccess(t.Context(), b.ID, image)
	if err != nil || !allowed {
		t.Fatal("header media inaccessible", err)
	}
	a.req("PUT", p("/communities/%d/appearance", id), map[string]any{"kind": "cover", "media_id": ""}, 204)
	allowed, err = s.store.MediaAccess(t.Context(), b.ID, image)
	if err != nil || allowed {
		t.Fatal("removed header still shared", err)
	}
}

func TestPolishMusicAccountPreferences(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "music_pref_a"), register(t, ts, "music_pref_b")
	id := "104bc150-2538-42ff-a2cc-6a51d4160700"
	if err := s.store.CreateTrack(t.Context(), store.NewTrack{ID: id, UploaderID: a.ID, Title: "Example", Artist: "Example Artist", DurationSec: 60, Size: 100, SourceSHA: []byte(id)}); err != nil {
		t.Fatal(err)
	}
	a.req("PUT", p("/music/artist/subscription?name=Missing+Artist"), nil, 404)
	a.req("PUT", p("/music/artist/subscription?name=Example+Artist"), nil, 204)
	a.req("PUT", p("/music/artist/subscription?name=Example+Artist"), nil, 204)
	if a.req("GET", p("/music/artist/subscription?name=example+artist"), nil, 200)["subscribed"] != true {
		t.Fatal("artist subscription lost")
	}
	a.req("PUT", p("/music/preferences/%s", id), map[string]any{"genre": "Рок"}, 204)
	a.req("PUT", p("/music/preferences/%s", id), map[string]any{"hidden": true}, 204)
	prefs := a.req("GET", p("/music/preferences"), nil, 200)
	if prefs["genres"].(map[string]any)[id] != "Рок" || len(prefs["hidden"].([]any)) != 1 {
		t.Fatal(prefs)
	}
	if len(b.req("GET", p("/music/preferences"), nil, 200)["genres"].(map[string]any)) != 0 {
		t.Fatal("music preferences leaked")
	}
	a.req("PUT", p("/music/preferences/%s", id), map[string]any{"genre": "invalid"}, 422)
	a.req("DELETE", p("/music/artist/subscription?name=Example+Artist"), nil, 204)
	if a.req("GET", p("/music/artist/subscription?name=Example+Artist"), nil, 200)["subscribed"] != false {
		t.Fatal("unsubscribe lost")
	}
}
