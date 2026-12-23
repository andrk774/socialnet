package httpapi

import (
	"fmt"
	"os/exec"
	"strings"
	"testing"

	"socialnet/internal/store"
)

func TestProfileMusicLayout(t *testing.T) {
	if exec.Command("node", "-e", "require('playwright')").Run() != nil {
		t.Skip("Playwright unavailable")
	}
	ts, s, _ := setupFull(t, 1000)
	owner := register(t, ts, "melody")
	verifyEmail(t, s, owner)
	owner.req("POST", p("/playlists"), map[string]any{"title": "Вечер"}, 201)
	titles := []string{"Баланс", "Холостым", "Tell Me Why Radio Edit", "Tell Me Why Original", "Длинное название трека для проверки обрезки", "Где-то далеко", "Следующая песня"}
	for i := len(titles) - 1; i >= 0; i-- {
		id := fmt.Sprintf("caed8eac-a9ef-4ad4-820d-%012d", i)
		tr := store.NewTrack{ID: id, UploaderID: owner.ID, Title: titles[i], Artist: "Исполнитель, второй исполнитель", DurationSec: 154 + i, Size: 100, SourceSHA: []byte(id)}
		if err := s.store.CreateTrack(t.Context(), tr); err != nil {
			t.Fatal(err)
		}
		if err := s.store.SetTrackCover(t.Context(), id, owner.ID, strings.Repeat("a", 64), 200, 200, false, ""); err != nil {
			t.Fatal(err)
		}
		if i < 2 {
			owner.req("PUT", p("/tracks/%s/release", id), map[string]any{"album": "Тест", "explicit": true}, 200)
		}
	}
	for i, name := range []string{"В дорогу", "Ритм дня", "Хиты 2025", "Лето", "Для работы", "Избранное"} {
		list, err := s.store.CreatePlaylist(t.Context(), owner.ID, name)
		if err != nil {
			t.Fatal(err)
		}
		if err := s.store.AddPlaylistTrack(t.Context(), list, fmt.Sprintf("caed8eac-a9ef-4ad4-820d-%012d", i)); err != nil {
			t.Fatal(err)
		}
	}
	friend := register(t, ts, "listener")
	verifyEmail(t, s, friend)
	befriend(t, owner, friend)
	for _, name := range []string{"river", "fox", "wave", "hidden"} {
		person := register(t, ts, name)
		verifyEmail(t, s, person)
		befriend(t, owner, person)
		if name == "hidden" {
			person.req("PATCH", p("/users/me/privacy"), map[string]any{"online_visibility": "only_me"}, 200)
		}
	}
	summary := owner.req("GET", p("/users/%d/friends?preview=1", owner.ID), nil, 200)
	if summary["total"] != float64(5) || summary["online_total"] != float64(4) || len(items(summary)) != 4 {
		t.Fatalf("friend summary: %v", summary)
	}
	if foreign := friend.req("GET", p("/users/%d/friends?preview=1", owner.ID), nil, 200); foreign["online_total"] != nil {
		t.Fatal("online summary visible to visitor")
	}
	admin := register(t, ts, "giftadmin")
	_ = setTestRole(t, s, admin.ID, "admin")
	mint(t, admin, friend.ID, 10000, "preview-gift")
	catalog := items(friend.req("GET", p("/gifts/catalog"), nil, 200))
	for i := 0; i < 4; i++ {
		friend.req("POST", p("/users/%d/gifts", owner.ID), map[string]any{"gift_id": catalog[i%len(catalog)].(map[string]any)["id"], "message": "С праздником", "anonymous": true, "idempotency_key": fmt.Sprintf("profilegift%d", i)}, 201)
	}
	owner.req("POST", p("/communities"), map[string]any{"name": "Меломаны", "slug": "melomany", "visibility": "open"}, 201)
	owner.req("POST", p("/posts"), map[string]any{"text": "Тестовая запись"}, 201)
	cmd := exec.Command("node", "../../web/e2e/profile-music.cjs", ts.URL)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, out)
	}
	t.Log(string(out))
	count, err := s.store.MusicCount(t.Context(), owner.ID)
	if err != nil || count != 6 {
		t.Fatalf("music count after removal: %d, %v", count, err)
	}
}
