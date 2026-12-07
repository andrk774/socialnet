package conference

import (
	"fmt"
	"testing"
)

func TestConfiguredCapacityAndLowering(t *testing.T) {
	r := New("Configured", 1)
	client := func(n int) string { return fmt.Sprintf("00000000-0000-4000-8000-%012d", n) }
	for i := 1; i <= 12; i++ {
		if err := r.ApplyWithLimits(int64(i), "s", "User", Action{Action: "join", Client: client(i), BroadcastConsent: true}, 1000, 12, 20); err != nil {
			t.Fatal(i, err)
		}
	}
	if r.ApplyWithLimits(13, "s", "User", Action{Action: "join", Client: client(13)}, 1000, 12, 20) == nil {
		t.Fatal("speaker capacity ignored")
	}
	if err := r.ApplyWithLimits(1, "s", "User", Action{Action: "broadcast", Client: client(1), Text: "Room stream", Value: true}, 1000, 12, 20); err != nil {
		t.Fatal(err)
	}
	for i := 101; i <= 120; i++ {
		if err := r.ApplyWithLimits(int64(i), "s", "Viewer", Action{Action: "join", Client: client(i), Viewer: true}, 1000, 12, 20); err != nil {
			t.Fatal(i, err)
		}
	}
	if r.ApplyWithLimits(121, "s", "Viewer", Action{Action: "join", Client: client(121), Viewer: true}, 1000, 12, 20) == nil {
		t.Fatal("viewer capacity ignored")
	}
	if err := r.ApplyWithLimits(12, "s", "User", Action{Action: "heartbeat", Client: client(12)}, 1001, 2, 1); err != nil {
		t.Fatal("existing member lost on lowering", err)
	}
	if err := r.ApplyWithLimits(120, "s", "Viewer", Action{Action: "join", Client: client(120), Viewer: true}, 1001, 2, 1); err != nil {
		t.Fatal("existing viewer lost on retry", err)
	}
	if len(r.People) != 32 {
		t.Fatal("lowering evicted participants")
	}
}
