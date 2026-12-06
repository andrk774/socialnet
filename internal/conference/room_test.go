package conference

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
)

func TestRoomIsolationConsentAndSignaling(t *testing.T) {
	const ca = "00000000-0000-4000-8000-000000000001"
	const cb = "00000000-0000-4000-8000-000000000002"
	const cv = "00000000-0000-4000-8000-000000000003"
	r := New("Private call", 1)
	now := int64(100000)
	act := func(uid int64, c string, a Action, want error) {
		t.Helper()
		a.Client = c
		err := r.Apply(uid, fmt.Sprint(uid), fmt.Sprint(uid), a, now)
		if !errors.Is(err, want) {
			t.Fatalf("%s: got %v want %v", a.Action, err, want)
		}
	}
	act(1, ca, Action{Action: "join", Mic: true}, nil)
	act(2, cb, Action{Action: "join", Mic: true}, nil)
	if err := r.Apply(2, "2", "2", Action{Action: "join", Client: ca}, now); !errors.Is(err, ErrForbidden) {
		t.Fatal("client spoof", err)
	}
	if err := r.Apply(1, "stolen", "1", Action{Action: "media", Client: ca}, now); !errors.Is(err, ErrForbidden) {
		t.Fatal("session spoof", err)
	}
	act(2, cb, Action{Action: "mute", Target: 1}, ErrForbidden)
	if r.Apply(1, "1", "1", Action{Action: "record", Client: ca, Value: true}, now) == nil {
		t.Fatal("recording without consent")
	}
	act(1, ca, Action{Action: "consent", RecordConsent: true, BroadcastConsent: true}, nil)
	act(2, cb, Action{Action: "consent", RecordConsent: true, BroadcastConsent: true}, nil)
	act(1, ca, Action{Action: "record", Value: true}, nil)
	act(1, ca, Action{Action: "broadcast", Value: true, Text: "Private stream"}, nil)
	act(3, cv, Action{Action: "join", Viewer: true}, nil)
	act(3, cv, Action{Action: "media", Mic: true}, ErrForbidden)
	act(3, cv, Action{Action: "signal", To: cb, Type: "answer", SDP: "v=0\r\nprivate", Key: cv}, ErrForbidden)
	act(1, ca, Action{Action: "signal", To: cb, Type: "offer", SDP: "v=0\r\nprivate", Key: ca}, nil)
	act(2, cb, Action{Action: "signal", To: ca, Type: "offer", SDP: "v=0", Key: cb}, ErrForbidden)
	preview := r.View(3, "3", "")
	if len(preview.Signals) != 0 {
		t.Fatal("unjoined client saw SDP")
	}
	own := r.View(2, "2", cb)
	if len(own.Signals) != 1 {
		t.Fatal("recipient lost signal")
	}
	for _, p := range own.People {
		if p.Session != "" {
			t.Fatal("session leaked")
		}
	}
	act(2, cb, Action{Action: "consent"}, nil)
	if r.Recording != "" || r.Broadcast != "" {
		t.Fatal("revocation failed")
	}
	act(1, ca, Action{Action: "zone_create", Text: "Private breakout"}, nil)
	act(2, cb, Action{Action: "zone_move", Target: 2, Zone: 1}, nil)
	if len(r.Signals) != 0 {
		t.Fatal("SDP retained across breakout transition")
	}
	act(1, ca, Action{Action: "signal", To: cb, Type: "offer", SDP: "v=0", Key: ca}, ErrForbidden)
	act(2, cb, Action{Action: "chat", Text: "private", Key: "one"}, nil)
	act(2, cb, Action{Action: "chat", Text: "private", Key: "one"}, nil)
	act(2, cb, Action{Action: "caption", Text: "private transcript"}, nil)
	if len(r.Chat) != 1 {
		t.Fatal("duplicate chat")
	}
	if view := r.View(1, "1", ca); len(view.Chat) != 0 || len(view.Captions) != 0 {
		t.Fatal("breakout leaked")
	}
	if len(r.View(2, "2", cb).Chat) != 1 {
		t.Fatal("missing own chat")
	}
	act(1, ca, Action{Action: "mute", Target: 2}, nil)
	if r.Person(cb).Mic || r.Person(cb).MuteVersion != 1 {
		t.Fatal("host mute")
	}
	act(2, cb, Action{Action: "caption", Text: "should not transcribe muted mic"}, ErrForbidden)
	raw, _ := json.Marshal(r)
	var restored Room
	if err := json.Unmarshal(raw, &restored); err != nil {
		t.Fatal(err)
	}
	restored.Prune(now, []int64{1, 3})
	if restored.Person(cb) != nil {
		t.Fatal("removed chat member still present")
	}
	r.Prune(now+31000, []int64{1, 2, 3})
	if len(r.People) != 0 || len(r.Signals) != 0 {
		t.Fatal("stale connections retained")
	}
}
func TestRoomBoundsAndEnding(t *testing.T) {
	r := New("test", 1)
	for i := 1; i <= MaxSpeakers; i++ {
		err := r.Apply(int64(i), "s", "user", Action{Action: "join", Client: fmt.Sprintf("00000000-0000-4000-8000-%012d", i)}, 1000)
		if err != nil {
			t.Fatal(err)
		}
	}
	if r.Apply(9, "s", "9", Action{Action: "join", Client: "00000000-0000-4000-8000-000000000009"}, 1000) == nil {
		t.Fatal("capacity ignored")
	}
	ca := r.People[0].Client
	if err := r.Apply(1, "s", "1", Action{Action: "signal", Client: ca, To: r.People[1].Client, Type: "offer", Key: ca, SDP: "v=0" + strings.Repeat("x", 64000)}, 1000); !errors.Is(err, ErrInvalid) {
		t.Fatal("unbounded SDP", err)
	}
	for i := 0; i < 300; i++ {
		if err := r.Apply(1, "s", "1", Action{Action: "chat", Client: ca, Text: "bounded", Key: fmt.Sprint(i)}, 1000); err != nil {
			t.Fatal(err)
		}
	}
	if len(r.Chat) != 256 {
		t.Fatal("chat unbounded")
	}
	if err := r.Apply(1, "s", "1", Action{Action: "end", Client: ca}, 1000); err != nil {
		t.Fatal(err)
	}
	if r.Apply(1, "s", "1", Action{Action: "join", Client: ca}, 1000) == nil || len(r.People) != 0 {
		t.Fatal("ended room reopened")
	}
}
