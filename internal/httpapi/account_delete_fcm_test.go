package httpapi

import "testing"

func TestAccountDeletionRemovesOwnFCMDevices(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "deletepush"), register(t, ts, "keeppush")
	for _, v := range []struct {
		id    int64
		token string
	}{{a.ID, "synthetic-delete-token-123456"}, {b.ID, "synthetic-retain-token-123456"}} {
		if err := s.store.SaveFCMDevice(t.Context(), v.id, v.token, "00000000-0000-4000-8000-000000000001"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.store.DeleteAccount(t.Context(), a.ID); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[int64]int{a.ID: 0, b.ID: 1} {
		var count int
		if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM fcm_devices WHERE user_id=$1`, id).Scan(&count); err != nil || count != want {
			t.Fatalf("devices after deletion: user=%d count=%d want=%d err=%v", id, count, want, err)
		}
	}
}
