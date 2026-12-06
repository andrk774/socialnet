package httpapi

import (
	"encoding/json"
	"os"
	"socialnet/internal/arcade"
	"testing"
)

func TestArcadeSaves(t *testing.T) {
	_, _, a, b, _ := setupWallet(t)
	path := p("/arcade/saves/tetris")
	data := map[string]any{"v": 1, "current": nil, "stats": map[string]int{"games": 2}, "settings": map[string]bool{"sound": false}}
	if a.req("GET", path, nil, 200)["revision"] != float64(0) {
		t.Fatal("not empty")
	}
	if a.req("PUT", path, map[string]any{"revision": 0, "data": data}, 200)["revision"] != float64(1) {
		t.Fatal("revision")
	}
	a.req("PUT", path, map[string]any{"revision": 0, "data": data}, 409)
	if b.req("GET", path, nil, 200)["revision"] != float64(0) {
		t.Fatal("other user's save exposed")
	}
	b.req("PUT", path, map[string]any{"revision": 1, "data": data}, 409)
	a.req("PUT", path, map[string]any{"revision": 1, "data": data}, 200)
	a.req("PUT", path, map[string]any{"revision": 1, "data": data}, 409)
	a.req("PUT", path, map[string]any{"revision": 2, "data": map[string]int{"v": 9}}, 422)
	a.req("GET", p("/arcade/saves/unknown"), nil, 404)
	if code, _ := a.do("GET", path, "", nil); code != 401 {
		t.Fatalf("unauthorized %d", code)
	}
}
func TestArcadeRanking(t *testing.T) {
	srv, _, a, b, _ := setupWallet(t)
	raw, e := os.ReadFile("../arcade/testdata/replays.json")
	if e != nil {
		t.Fatal(e)
	}
	var fixtures []struct {
		Seed         uint32
		Mode         string
		Events       []arcade.Event
		Ticks, Score int
	}
	if e = json.Unmarshal(raw, &fixtures); e != nil {
		t.Fatal(e)
	}
	f := fixtures[0]
	run := a.req("POST", p("/arcade/runs"), map[string]any{"mode": "classic"}, 201)
	id := run["id"].(string)
	if _, e = srv.store.Pool().Exec(t.Context(), `UPDATE arcade_runs SET seed=$2,created_at=now()-interval '1 hour' WHERE id=$1`, id, int64(f.Seed)); e != nil {
		t.Fatal(e)
	}
	body := map[string]any{"events": f.Events, "ticks": f.Ticks}
	b.req("POST", p("/arcade/runs/%s", id), body, 404)
	a.req("POST", p("/arcade/runs/%s", id), map[string]any{"events": []any{}, "ticks": 1}, 422)
	got := a.req("POST", p("/arcade/runs/%s", id), body, 200)
	if got["score"] != float64(f.Score) {
		t.Fatal(got)
	}
	a.req("POST", p("/arcade/runs/%s", id), body, 200)
	rank := items(b.req("GET", p("/arcade/ranking?mode=classic"), nil, 200))
	if len(rank) != 1 {
		t.Fatal(rank)
	}
	a.req("POST", p("/arcade/runs"), map[string]any{"mode": "practice"}, 422)
	a.req("POST", p("/arcade/runs"), map[string]any{"mode": "classic", "score": 999}, 400)
}
