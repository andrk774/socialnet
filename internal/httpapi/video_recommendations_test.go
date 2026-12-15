package httpapi

import "testing"

func TestRecommendedVideos(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "video_first"), register(t, ts, "video_next")
	viewer, other := register(t, ts, "video_fan"), register(t, ts, "video_guest")
	video := func(owner int64, audience string) string {
		t.Helper()
		var id string
		err := s.store.Pool().QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience,mp4)
			VALUES($1,'orchid film','ready',30,'\x00',$2,'360p') RETURNING id::text`, owner, audience).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	seed := video(a.ID, "everyone")
	seedPost := idOf(a.req("POST", p("/posts"), map[string]any{"text": "first", "video_ids": []string{seed}}, 201))
	related := idOf(a.req("POST", p("/posts"), map[string]any{"text": "#music", "video_ids": []string{video(a.ID, "everyone")}}, 201))
	fresh := idOf(b.req("POST", p("/posts"), map[string]any{"text": "#travel", "video_ids": []string{video(b.ID, "everyone")}}, 201))
	b.req("POST", p("/posts"), map[string]any{"text": "private", "video_ids": []string{video(b.ID, "only_me")}}, 201)
	const url = "/video-feed?mode=recommended"
	first := func(want int64, reason string) {
		t.Helper()
		page := viewer.req("GET", p(url+"&limit=2"), nil, 200)
		list := items(page)
		if len(list) != 2 || idOf(list[0].(map[string]any)) != want || list[0].(map[string]any)["recommendation_reason"] != reason || int64(page["next_cursor"].(float64)) != related {
			t.Fatalf("wrong order, reason or cursor: %v", page)
		}
	}
	first(fresh, "Новое и популярное")
	viewer.req("PUT", p("/videos/%s/saved", seed), nil, 204)
	first(related, "Автор из «Смотреть позже»")
	next := items(viewer.req("GET", p(url+"&limit=2&before=%d", related), nil, 200))
	if len(next) != 1 || idOf(next[0].(map[string]any)) != seedPost {
		t.Fatal("ranked page repeated or skipped an item")
	}
	if idOf(items(other.req("GET", p(url), nil, 200))[0].(map[string]any)) != fresh {
		t.Fatal("viewer signal leaked to another account")
	}
	viewer.req("DELETE", p("/videos/%s/saved", seed), nil, 204)
	viewer.req("PUT", p("/videos/%s/progress", seed), map[string]any{"position": 21, "watched": 15}, 200)
	first(related, "Автор из истории просмотра")
	viewer.req("DELETE", p("/video-history"), nil, 204)
	first(fresh, "Новое и популярное")
	if _, err := s.store.Follow(t.Context(), viewer.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	first(related, "Из ваших подписок")
	if err := s.store.Unfollow(t.Context(), viewer.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"hidden_words": []string{"orchid"}}, 200)
	if len(items(viewer.req("GET", p(url), nil, 200))) != 0 {
		t.Fatal("hidden words in video titles must also be excluded")
	}
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"music"}}, 200)
	first(related, "По вашим интересам")
	viewer.req("PUT", p("/posts/%d/recommendation-hide", related), nil, 200)
	if len(items(viewer.req("GET", p(url+"&topic=music"), nil, 200))) != 0 {
		t.Fatal("ignored hidden recommendation")
	}
	viewer.req("DELETE", p("/posts/%d/recommendation-hide", related), nil, 200)
	viewer.req("PUT", p("/feed/preferences"), map[string]any{"hidden_topics": []string{"travel"}}, 200)
	if len(items(viewer.req("GET", p(url), nil, 200))) != 2 || len(items(viewer.req("GET", p("/video-feed"), nil, 200))) != 3 {
		t.Fatal("topic exclusion should apply only to recommendations")
	}
	a.req("POST", p("/users/%d/block", viewer.ID), nil, 204)
	if len(items(viewer.req("GET", p(url), nil, 200))) != 0 {
		t.Fatal("blocked or private video recommended")
	}
}
