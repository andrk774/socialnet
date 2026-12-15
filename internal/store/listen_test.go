package store

import "testing"

func TestListenPosition(t *testing.T) {
	for _, c := range []struct {
		ms, age, duration int
		playing           bool
		want              int
	}{
		{4000, 2500, 60, true, 6500},
		{4000, 2500, 60, false, 4000},
		{4000, -20, 60, true, 4000},
		{4000, 2500, 5, true, 4999},
		{4000, 2500, 0, true, 6500},
	} {
		if got := listenPosition(c.ms, c.age, c.duration, c.playing); got != c.want {
			t.Errorf("%+v: got %d", c, got)
		}
	}
}
