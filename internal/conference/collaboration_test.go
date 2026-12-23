package conference

import (
	"strings"
	"testing"
)

func TestLobbyAndBoard(t *testing.T) {
	r := New("Test", 1)
	r.Lobby = true
	a, b, c := strings.Repeat("1", 36), strings.Repeat("2", 36), strings.Repeat("3", 36)
	apply := func(id int64, client string, act Action, ok bool) {
		t.Helper()
		act.Client = client
		if err := r.Apply(id, "s", "Member", act, 10); (err == nil) != ok {
			t.Fatalf("%s user=%d err=%v", act.Action, id, err)
		}
	}
	apply(1, a, Action{Action: "join"}, true)
	apply(2, b, Action{Action: "join"}, false)
	apply(2, b, Action{Action: "request_entry"}, true)
	apply(2, b, Action{Action: "admit", Target: 2}, false)
	if v := r.View(3, "s", c); len(v.Queue) != 0 || len(v.People) != 0 {
		t.Fatal("pending members exposed")
	}
	if v := r.View(1, "s", a); len(v.Queue) != 1 || v.Queue[0].Session != "" || v.Queue[0].Client != "" {
		t.Fatal("ticket metadata")
	}
	apply(1, a, Action{Action: "deny", Target: 2}, true)
	apply(2, b, Action{Action: "join"}, false)
	apply(2, b, Action{Action: "request_entry"}, true)
	apply(1, a, Action{Action: "admit", Target: 2}, true)
	apply(2, c, Action{Action: "join"}, false)
	apply(2, b, Action{Action: "join"}, true)
	card := Action{Action: "board_add", Type: "task", Text: "Доклад", Key: "op"}
	apply(1, a, card, true)
	apply(1, a, card, true)
	if len(r.View(2, "s", b).Board) != 1 || len(r.View(3, "s", c).Board) != 0 {
		t.Fatal("board read scope")
	}
	apply(2, b, Action{Action: "board_delete", Target: r.Board[0].ID}, false)
	apply(1, a, Action{Action: "board_done", Target: r.Board[0].ID, Value: true}, true)
	if !r.Board[0].Done {
		t.Fatal("task not completed")
	}
	apply(1, a, Action{Action: "zone_create", Text: "Зал"}, true)
	apply(1, a, Action{Action: "zone_move", Target: 2, Zone: 1}, true)
	if len(r.View(2, "s", b).Board) > 0 {
		t.Fatal("board crossed zones")
	}
	apply(2, b, card, false)
	apply(2, b, Action{Action: "leave"}, true)
	apply(2, b, Action{Action: "join"}, false)
	apply(2, b, Action{Action: "request_entry"}, true)
	r.Prune(50000, []int64{1, 2})
	if len(r.Queue) > 0 {
		t.Fatal("old ticket")
	}
}
