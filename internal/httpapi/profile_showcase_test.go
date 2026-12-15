package httpapi

import (
	"slices"
	"testing"
	"time"
)

func TestShowcaseValues(t *testing.T) {
	start := time.Date(2020, 2, 29, 7, 0, 0, 0, time.UTC)
	if memberYears(start, start.AddDate(1, 0, 0).Add(-time.Second)) != 0 || memberYears(start, start.AddDate(4, 0, 0)) != 4 {
		t.Fatal("anniversary")
	}
	got := commonInterests("походы; музыка\nКино", " КИНО, кино, спорт;Музыка")
	if !slices.Equal(got, []string{"КИНО", "Музыка"}) {
		t.Fatal(got)
	}
	if !validPlayedSeconds([]int16{1, 3, 180}) || validPlayedSeconds([]int16{2, 2}) || validPlayedSeconds([]int16{181}) || validPlayedSeconds([]int16{0}) {
		t.Fatal("played ranges")
	}
	v := showcaseSettings{Theme: "forest", Blocks: []string{"about", "media"}}
	if !v.valid() {
		t.Fatal("invalid block list")
	}
	v.Blocks = append(v.Blocks, "about")
	if v.valid() {
		t.Fatal("duplicate block")
	}
}

func TestShowcaseAndMemories(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a := register(t, ts, "portrait")
	path := p("/users/%d/showcase", a.ID)
	v := map[string]any{"theme": "sea", "blocks": []string{"badges", "about"}, "revision": 0}
	a.req("PUT", p("/users/me/showcase"), v, 200)
	loaded := a.req("GET", path, nil, 200)["settings"].(map[string]any)
	if loaded["theme"] != "sea" || loaded["revision"] != float64(1) {
		t.Fatal(loaded)
	}
	a.req("PUT", p("/users/me/profile-sections/interests"), map[string]any{
		"fields": map[string]string{"interests": "музыка"}, "visibility": "friends", "revision": 0,
	}, 200)
	preview := a.req("GET", path+"?preview=friend", nil, 200)
	if preview["sections"].([]any)[0] != "interests" {
		t.Fatal(preview)
	}
	if _, err := s.store.Pool().Exec(t.Context(), `INSERT INTO posts(author_id,text,created_at)
 VALUES($1,'Запись из архива','2020-02-29T08:00:00Z')`, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.store.Pool().Exec(t.Context(), `WITH photo AS (
 INSERT INTO media(owner_id,mime,width,height,size_bytes) VALUES($1,'image/jpeg',80,60,150) RETURNING id)
 INSERT INTO stories(author_id,caption,media_id,created_at,expires_at)
 SELECT $1,'Фото из архива',id,'2020-02-29T08:00:00Z','2020-03-01T08:00:00Z' FROM photo`, a.ID); err != nil {
		t.Fatal(err)
	}
	for _, kind := range []string{"posts", "stories"} {
		if len(items(a.req("GET", p("/users/me/memories?kind=%s&day=02-29", kind), nil, 200))) != 1 {
			t.Fatal(kind)
		}
	}
}
