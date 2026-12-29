package httpapi

import (
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
)

func ideaPhoto(t *testing.T, s *Server, u *tuser, text string) int64 {
	t.Helper()
	id, err := s.store.CreatePhotoMedia(t.Context(), u.ID, "image/jpeg", 100, 200, 512)
	if err != nil {
		t.Fatal(err)
	}
	return idOf(u.req("POST", p("/posts"), map[string]any{"text": text, "photo_ids": []string{id}, "audience": "everyone"}, 201))
}

func ideaIDs(page map[string]any) []int64 {
	var ids []int64
	for _, v := range items(page) {
		ids = append(ids, idOf(v.(map[string]any)))
	}
	return ids
}

func TestIdeasFeed(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, v := register(t, ts, "ideas_a"), register(t, ts, "ideas_b"), register(t, ts, "ideas_v")
	root := p("/feed/ideas")
	if status, _ := newClient(t, ts.URL).do("GET", root, "", nil); status != 401 {
		t.Fatalf("anonymous: %d", status)
	}
	resp, err := http.Get(ts.URL + "/ideas")
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	if err != nil || resp.StatusCode != 200 || !strings.Contains(string(body), `id="app"`) {
		t.Fatal("missing SPA entry", err, resp.StatusCode)
	}
	get := func(path string) map[string]any { return v.req("GET", root+path, nil, 200) }
	if rows, ok := get("")["items"].([]any); !ok || len(rows) != 0 {
		t.Fatalf("empty feed: %v", rows)
	}
	for _, path := range []string{"?mode=all", "?topic=invalid", "?q=" + strings.Repeat("x", 65), "?limit=51", "?limit=0", "?limit=abc"} {
		v.req("GET", root+path, nil, 422)
	}
	v.req("GET", root+"?before=123", nil, 400)
	a.req("POST", p("/posts"), map[string]any{"text": "plain text"}, 201)
	ideaPhoto(t, s, v, "mine")
	befriend(t, a, v)
	savedIdeaPhoto(t, s, a, "friends")
	savedIdeaPhoto(t, s, a, "only_me")
	art := ideaPhoto(t, s, a, "Галерея #art")
	food := ideaPhoto(t, s, b, "#еда Рецепты выпечки 100%")
	trip := ideaPhoto(t, s, a, "Travel tips")
	if ids := ideaIDs(get("?topic=food&q=" + url.QueryEscape("РЕЦЕПТ"))); !slices.Equal(ids, []int64{food}) {
		t.Fatal("Russian search", ids)
	}
	if ids := ideaIDs(get("?q=%25")); !slices.Equal(ids, []int64{food}) {
		t.Fatal("literal search", ids)
	}
	if ids := ideaIDs(get("?topic=travel")); !slices.Equal(ids, []int64{trip}) {
		t.Fatal("English topic", ids)
	}
	first := get("?limit=1")
	all := ideaIDs(get("?mode=day"))
	if len(all) != 3 || len(first["topics"].([]any)) != 12 || all[0] != ideaIDs(first)[0] || !slices.Equal(all, ideaIDs(get(""))) {
		t.Fatal("unstable or incorrect day selection", all)
	}
	cursor := first["next_cursor"].(string)
	v.req("GET", root+"?mode=personal&before="+cursor, nil, 400)
	v.req("GET", root+"?q=a&before="+cursor, nil, 400)
	v.req("GET", root+"?before="+cursor+"zzz", nil, 400)
	b.req("GET", root+"?before="+cursor, nil, 400)
	v.req("PUT", p("/posts/%d/recommendation-hide", all[1]), nil, 200)
	tail := get("?before=" + cursor)
	if !slices.Equal(ideaIDs(tail), all[2:]) || tail["next_cursor"] != nil {
		t.Fatal("hidden post, skip or repeat", tail)
	}
	v.req("DELETE", p("/posts/%d/recommendation-hide", all[1]), nil, 200)
	v.req("POST", p("/posts/%d/like", art), map[string]any{}, 200)
	if got := ideaIDs(get("?mode=personal")); got[0] != art {
		t.Fatal("reaction", got)
	}
	v.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"еда"}}, 200)
	if got := ideaIDs(get("?mode=personal")); got[0] != food {
		t.Fatal("preferences", got)
	}
	if got := ideaIDs(get("?mode=trending")); got[0] != art {
		t.Fatal("trends", got)
	}
	if _, err := s.store.Pool().Exec(t.Context(), "UPDATE posts SET created_at=now()-interval '8 days' WHERE id=$1", art); err != nil {
		t.Fatal(err)
	}
	if slices.Contains(ideaIDs(get("?mode=trending")), art) {
		t.Fatal("old trend")
	}
	a.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "friends"}, 200)
	v.req("GET", p("/posts/%d", art), nil, 200)
	if ids := ideaIDs(get("")); !slices.Equal(ids, []int64{food}) {
		t.Fatal("closed friend profile", ids)
	}
	v.req("PUT", p("/feed/preferences"), map[string]any{"hidden_topics": []string{"еда"}}, 200)
	if len(ideaIDs(get(""))) != 0 {
		t.Fatal("hidden topic")
	}
}

func TestIdeasVideoPrivacy(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, v := register(t, ts, "ideas_video"), register(t, ts, "ideas_fan")
	befriend(t, a, v)
	for _, audience := range []string{"everyone", "friends"} {
		var id string
		err := s.store.Pool().QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience,mp4)
    VALUES($1,'Mountain concert','ready',45,'\x00',$2,'360p') RETURNING id::text`, a.ID, audience).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		a.req("POST", p("/posts"), map[string]any{"text": "video", "video_ids": []string{id}}, 201)
	}
	path := p("/feed/ideas?topic=music&q=mountain")
	rows := items(v.req("GET", path, nil, 200))
	if len(rows) != 1 || len(rows[0].(map[string]any)["videos"].([]any)) != 1 {
		t.Fatal("video selection", rows)
	}
	v.req("PUT", p("/feed/preferences"), map[string]any{"hidden_words": []string{"concert"}}, 200)
	if len(items(v.req("GET", path, nil, 200))) != 0 {
		t.Fatal("video title exclusions ignored")
	}
}

func TestIdeasWindowPaging(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, v := register(t, ts, "ideas_many"), register(t, ts, "ideas_scroll")
	media, err := s.store.CreatePhotoMedia(t.Context(), a.ID, "image/jpeg", 80, 60, 100)
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.store.Pool().Exec(t.Context(), `WITH added AS (
   INSERT INTO posts(author_id,text,audience) SELECT $1,'Фото '||n,'everyone' FROM generate_series(1,203) n RETURNING id)
   INSERT INTO post_media(post_id,media_id,position) SELECT id,$2,0 FROM added`, a.ID, media)
	if err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{"day", "personal", "trending"} {
		seen := map[int64]bool{}
		before := ""
		for i := 0; i < 12; i++ {
			page := v.req("GET", p("/feed/ideas?mode=%s&limit=37&before=%s", mode, before), nil, 200)
			for _, id := range ideaIDs(page) {
				if seen[id] {
					t.Fatalf("%s repeated id %d", mode, id)
				}
				seen[id] = true
			}
			before, _ = page["next_cursor"].(string)
			if before == "" {
				break
			}
			if len(before) > 4096 {
				t.Fatalf("overlong cursor %d", len(before))
			}
		}
		if before != "" || len(seen) != 203 {
			t.Fatalf("incomplete %s window %d", mode, len(seen))
		}
	}
}

func TestIdeasClosedGroupPrivacy(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, v := register(t, ts, "ideas_group"), register(t, ts, "ideas_member")
	cid := idOf(a.req("POST", p("/communities"), map[string]any{"slug": "ideas_closed", "name": "Мастерская", "visibility": "closed"}, 201))
	photo, err := s.store.CreatePhotoMedia(t.Context(), a.ID, "image/jpeg", 80, 60, 100)
	if err != nil {
		t.Fatal(err)
	}
	id := idOf(a.req("POST", p("/posts"), map[string]any{"text": "Своими руками", "community_id": cid, "photo_ids": []string{photo}}, 201))
	v.req("POST", p("/communities/%d/join", cid), nil, 202)
	a.req("POST", p("/communities/%d/requests/%d/approve", cid, v.ID), nil, 204)
	v.req("GET", p("/posts/%d", id), nil, 200)
	if len(ideaIDs(v.req("GET", p("/feed/ideas"), nil, 200))) != 0 {
		t.Fatal("closed community post recommended to a member")
	}
	v.req("PUT", p("/feed/ideas/saved/%d", id), nil, 404)
}
