package httpapi

import (
	"bufio"
	"context"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"

	"socialnet/internal/store"
)

func TestModeratorBotAdvice(t *testing.T) {
	now := time.Now()
	for _, test := range []struct {
		reason string
		age    time.Duration
		urgent bool
	}{
		{"Спам", 0, false}, {"Шантаж", 0, true}, {"Реклама", time.Hour * 25, true}, {"угрозы", 0, true},
	} {
		advice := reviewFor(store.Report{Reason: test.reason, CreatedAt: now.Add(-test.age)}, now)
		if advice.Urgent != test.urgent || advice.Advice == "" {
			t.Fatal(advice)
		}
	}
}

func TestModeratorBotQueue(t *testing.T) {
	path := filepath.Join(t.TempDir(), "m.sock")
	t.Setenv("MANGO_BOT_SOCKET", path)
	ts, srv, _ := setupFull(t, 1000)
	a, b, m := register(t, ts, "author"), register(t, ts, "reader"), register(t, ts, "reviewer")
	_ = setTestRole(t, srv, m.ID, "moderator")
	b.req("POST", p("/reports"), map[string]any{"target_type": "user", "target_id": a.ID, "reason": "Угрозы тест"}, 201)
	check := func(want bool) {
		t.Helper()
		data := items(m.req("GET", p("/mod/reports"), nil, 200))
		if len(data) != 1 {
			t.Fatal("report count")
		}
		advice, ok := data[0].(map[string]any)["review"].(map[string]any)
		if ok != want || (ok && advice["urgent"] != true) {
			t.Fatal("unexpected advice")
		}
	}
	check(false)
	if live := os.Getenv("MANGO_TEST_BOT_SOCKET"); live != "" {
		t.Setenv("MANGO_BOT_SOCKET", live)
		check(true)
		t.Setenv("MANGO_BOT_SOCKET", path)
	}
	l, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	lines := make(chan string, 2)
	go func() {
		for _, reply := range []string{"1\n", "0\n"} {
			c, e := l.Accept()
			if e != nil {
				return
			}
			c.SetDeadline(time.Now().Add(time.Second))
			line, _ := bufio.NewReader(c).ReadString('\n')
			lines <- line
			c.Write([]byte(reply))
			c.Close()
		}
	}()
	b.req("GET", p("/mod/reports"), nil, 403)
	check(true)
	check(false)
	for i := 0; i < 2; i++ {
		select {
		case line := <-lines:
			if line != "1\n" {
				t.Fatal("unexpected metrics")
			}
		case <-time.After(time.Second):
			t.Fatal("timeout")
		}
	}
	if moderatorEnabled(context.Background(), 201) {
		t.Fatal("invalid count")
	}
}
