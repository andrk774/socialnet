package httpapi

import (
	"fmt"
	"os/exec"
	"strings"
	"testing"

	"socialnet/internal/store"
)

func TestSections(t *testing.T) {
	if exec.Command("node", "-e", "require('playwright')").Run() != nil {
		t.Skip("Playwright unavailable")
	}
	ts, srv, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bob"), register(t, ts, "carol")
	verifyEmail(t, srv, a, b, c)
	befriend(t, a, b)
	c.req("POST", p("/users/%d/friend", a.ID), nil, 200)
	titles := []string{"Баланс", "Холостым", "Tell Me Why Radio Edit", "Tell Me Why Original Mix", "Дисней", "Последняя электричка", "Летний дождь", "Далеко от дома", "Счастье", "Движение", "Невесомость", "Звёздный свет"}
	for i := len(titles) - 1; i >= 0; i-- {
		id := fmt.Sprintf("9f0a0c31-a639-44f6-901a-%012d", i)
		tr := store.NewTrack{ID: id, UploaderID: a.ID, Title: titles[i], Artist: []string{"Север, Ветер", "Зима", "Supermode, Axwell, Steve Angello"}[i%3], DurationSec: 150 + i*11, Size: 100, SourceSHA: []byte(id)}
		if err := srv.store.CreateTrack(t.Context(), tr); err != nil {
			t.Fatal(err)
		}
		if err := srv.store.SetTrackCover(t.Context(), id, a.ID, strings.Repeat("a", 64), 200, 200, false, ""); err != nil {
			t.Fatal(err)
		}
		if i < 2 {
			a.req("PUT", p("/tracks/%s/release", id), map[string]any{"album": "Зима", "explicit": true}, 200)
		}
	}
	cmd := exec.Command("node", "../../web/e2e/sections.cjs", ts.URL)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, out)
	}
	t.Log(string(out))
}
