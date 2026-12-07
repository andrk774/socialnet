package arcade

import (
	"encoding/json"
	"os"
	"testing"
)

func TestReplayMatchesBrowserEngine(t *testing.T) {
	raw, err := os.ReadFile("testdata/replays.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Seed                uint32
		Mode                string
		Events              []Event
		Ticks, Score, Lines int
		Won                 bool
	}
	if err = json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		r, e := Replay(c.Seed, c.Mode, c.Events, c.Ticks)
		if e != nil || r.Score != c.Score || r.Lines != c.Lines || r.Won != c.Won {
			t.Fatalf("seed %d ticks %d got %+v err %v want score %d lines %d", c.Seed, c.Ticks, r, e, c.Score, c.Lines)
		}
	}
}
func TestReplayRejectsTampering(t *testing.T) {
	for _, c := range []struct {
		mode   string
		events []Event
		ticks  int
	}{{"practice", nil, 10}, {"classic", nil, -1}, {"classic", nil, 36001}, {"classic", nil, 1}, {"classic", []Event{{0, "score=99999"}}, 1}, {"classic", []Event{{2, "left"}, {1, "right"}}, 3}, {"classic", []Event{{-1, "drop"}}, 3}, {"classic", []Event{{0, "left"}, {0, "left"}, {0, "left"}, {0, "left"}, {0, "left"}, {0, "left"}, {0, "left"}, {0, "left"}, {0, "left"}}, 1000}} {
		if _, e := Replay(42, c.mode, c.events, c.ticks); e == nil {
			t.Fatalf("accepted %+v", c)
		}
	}
}
