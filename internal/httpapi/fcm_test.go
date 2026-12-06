package httpapi

import (
	"context"
	"errors"
	"socialnet/internal/store"
	"strings"
	"testing"
)

func TestFCMOwnership(t *testing.T) {
	_, s, _ := setupFull(t, 100)
	ctx := context.Background()
	a, err := s.store.CreateUser(ctx, "fcm-a@example.test", "fcm_a", "hash", "A", "")
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.store.CreateUser(ctx, "fcm-b@example.test", "fcm_b", "hash", "B", "")
	if err != nil {
		t.Fatal(err)
	}
	token := strings.Repeat("t", 30)
	binding := "11111111-1111-4111-8111-111111111111"
	if err = s.store.SaveFCMDevice(ctx, a.ID, token, binding); err != nil {
		t.Fatal(err)
	}
	if err = s.store.SaveFCMDevice(ctx, b.ID, token, binding); !errors.Is(err, store.ErrConflict) {
		t.Fatalf("other user stole token: %v", err)
	}
	if err = s.store.DeleteFCMDevice(ctx, b.ID, token, binding); err != nil {
		t.Fatal(err)
	}
	devices, err := s.store.FCMDevices(ctx, a.ID)
	if err != nil || len(devices) != 1 {
		t.Fatalf("ownership violated: %v", err)
	}
	if err = s.store.DeleteFCMDevice(ctx, a.ID, token, "wrong-binding"); err != nil {
		t.Fatal(err)
	}
	devices, _ = s.store.FCMDevices(ctx, a.ID)
	if len(devices) != 1 {
		t.Fatal("stale binding removed current registration")
	}
	if err = s.store.DeleteFCMDevice(ctx, a.ID, token, binding); err != nil {
		t.Fatal(err)
	}
	devices, _ = s.store.FCMDevices(ctx, a.ID)
	if len(devices) != 0 {
		t.Fatal("registration not removed")
	}
}
