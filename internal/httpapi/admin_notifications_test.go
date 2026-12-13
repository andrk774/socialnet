package httpapi

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"

	"socialnet/internal/store"
)

func TestAdminNotifications(t *testing.T) {
	srv, admin, anna, bob, _ := setupWallet(t)
	payload := func(key, kind, body string) map[string]any {
		return map[string]any{"request_id": key, "kind": kind, "body": body}
	}
	key := "1ef912c8-d671-4997-a894-7f3c12bab001"
	path := p("/admin/users/%d/notifications", anna.ID)
	anna.req("POST", path, payload(key, "service", "private"), 403)
	admin.req("POST", path, payload(key, "service", "  "), 422)
	admin.req("POST", path, payload(key, "fake", "text"), 422)
	admin.req("POST", path, payload(key, "team", strings.Repeat("я", 4001)), 422)
	admin.req("POST", p("/admin/users/999999/notifications"), payload(key, "team", "text"), 404)
	sub := srv.hub.Subscribe(anna.ID)
	defer srv.hub.Unsubscribe(sub)
	other := srv.hub.Subscribe(bob.ID)
	defer srv.hub.Unsubscribe(other)
	for i, kind := range []string{"service", "team"} {
		k := fmt.Sprintf("1ef912c8-d671-4997-a894-7f3c12bab00%d", i+1)
		body := "Тестовое уведомление\n<svg onload=alert(1)> — обычный текст"
		receipt := admin.req("POST", path, payload(k, kind, body), 201)
		again := admin.req("POST", path, payload(k, kind, body), 200)
		if again["notification_id"] != receipt["notification_id"] || again["replayed"] != true {
			t.Fatal("retry duplicated")
		}
		admin.req("POST", path, payload(k, kind, body+"!"), 409)
		conv := int64(receipt["conversation_id"].(float64))
		ns := items(anna.req("GET", p("/notifications"), nil, 200))
		n := ns[0].(map[string]any)
		if n["body"] != body || n["type"] != "admin_"+kind || n["conversation_id"] != float64(conv) {
			t.Fatalf("bad inbox: %v", n)
		}
		ms := items(anna.req("GET", p("/conversations/%d/messages", conv), nil, 200))
		if len(ms) != 1 || ms[0].(map[string]any)["body"] != body {
			t.Fatalf("bad chat: %v", ms)
		}
		bob.req("GET", p("/conversations/%d/messages", conv), nil, 404)
		sender := int64(n["actor"].(map[string]any)["id"].(float64))
		admin.req("POST", p("/admin/users/%d/notifications", sender), payload("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "service", "x"), 404)
		admin.req("POST", p("/admin/users/%d/password-reset", sender), map[string]any{}, 400)
		if err := srv.store.AdminSetPassword(t.Context(), sender, "new-hash"); !errors.Is(err, store.ErrNotFound) {
			t.Fatalf("sender password editable: %v", err)
		}
		if err := setTestRole(t, srv, sender, "admin"); !errors.Is(err, store.ErrNotFound) {
			t.Fatalf("sender role editable: %v", err)
		}
		admin.req("PUT", p("/admin/users/%d/account-label", sender), map[string]any{"kind": ""}, 404)
	}
	if len(sub.Send) != 4 {
		t.Fatalf("want one message and notification event each, got %d", len(sub.Send))
	}
	if len(other.Send) != 0 || len(items(bob.req("GET", p("/notifications"), nil, 200))) != 0 {
		t.Fatal("recipient isolation failed")
	}
	anna.req("DELETE", p("/notifications"), nil, 204)
	admin.req("POST", path, payload(key, "service", "Тестовое уведомление\n<svg onload=alert(1)> — обычный текст"), 200)
	if len(items(anna.req("GET", p("/notifications"), nil, 200))) != 0 {
		t.Fatal("retry resurrected cleared notification")
	}
}

func TestAdminNotificationConcurrencyAndRollback(t *testing.T) {
	srv, admin, anna, _, _ := setupWallet(t)
	key := "1ef912c8-d671-4997-a894-7f3c12bab011"
	var wg sync.WaitGroup
	errs := make(chan error, 12)
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := srv.store.SendAdminNotification(context.Background(), admin.ID, anna.ID, key, "team", "Once", false)
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	var count int
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM messages WHERE body='Once'`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("duplicates %d %v", count, err)
	}
	_, err := srv.store.Pool().Exec(t.Context(), `CREATE FUNCTION fail_test_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$; CREATE TRIGGER fail_test BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION fail_test_notification()`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = srv.store.SendAdminNotification(t.Context(), admin.ID, anna.ID, "1ef912c8-d671-4997-a894-7f3c12bab012", "service", "Rollback", false)
	if err == nil {
		t.Fatal("expected injected failure")
	}
	if err = srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM messages WHERE body='Rollback'`).Scan(&count); err != nil || count != 0 {
		t.Fatal("partial commit")
	}
}

func TestAdminNotificationBatches(t *testing.T) {
	srv, admin, anna, bob, reg := setupWallet(t)
	req := map[string]any{"request_id": "1ef912c8-d671-4997-a894-7f3c12bab021", "kind": "team", "body": "Selected", "user_ids": []int64{anna.ID, bob.ID, anna.ID}}
	anna.req("POST", p("/admin/notifications"), req, 403)
	b := admin.req("POST", p("/admin/notifications"), req, 202)
	if b["total"] != float64(2) {
		t.Fatal(b)
	}
	admin.req("POST", p("/admin/notifications"), req, 202)
	req["body"] = "Changed"
	admin.req("POST", p("/admin/notifications"), req, 409)
	ds, err := srv.store.ProcessAdminNotificationBatch(t.Context())
	if err != nil || len(ds) != 2 {
		t.Fatalf("selected delivery %v %v", ds, err)
	}
	for _, d := range ds {
		srv.publishAdminNotification(t.Context(), d.Recipient, d.Receipt)
	}
	ds, err = srv.store.ProcessAdminNotificationBatch(t.Context())
	if err != nil || len(ds) != 0 {
		t.Fatal("batch resent")
	}
	// More than one worker chunk; snapshot ignores subsequently registered users.
	_, err = srv.store.Pool().Exec(t.Context(), `INSERT INTO users(email,username,password_hash,first_name) SELECT 'bulk'||g||'@example.test','bulk'||g,'!fixture','Bulk' FROM generate_series(1,52) g`)
	if err != nil {
		t.Fatal(err)
	}
	key := "1ef912c8-d671-4997-a894-7f3c12bab022"
	all := admin.req("POST", p("/admin/notifications"), map[string]any{"request_id": key, "kind": "service", "body": "All", "all": true}, 202)
	if all["total"] != float64(55) {
		t.Fatalf("all recipients: %v", all)
	}
	late := reg("late")
	if _, err = srv.store.Pool().Exec(t.Context(), `UPDATE users SET banned_at=now() WHERE id=$1`, bob.ID); err != nil {
		t.Fatal(err)
	}
	// A fresh Store each time simulates resuming committed progress after a restart.
	for i := 0; i < 3; i++ {
		st := store.New(srv.store.Pool())
		if _, err = st.ProcessAdminNotificationBatch(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	done := admin.req("GET", p("/admin/notifications/%s", key), nil, 200)
	if done["status"] != "completed" || done["processed"] != float64(55) || done["skipped"] != float64(1) {
		t.Fatal(done)
	}
	if len(items(late.req("GET", p("/notifications"), nil, 200))) != 0 {
		t.Fatal("snapshot expanded")
	}
	var count int
	if err = srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM notifications WHERE body='All'`).Scan(&count); err != nil || count != 54 {
		t.Fatalf("all count: %d %v", count, err)
	}
}

func TestAdminNotificationPushPrivacy(t *testing.T) {
	id := int64(13)
	p := pushText(&store.Notification{Type: "admin_service", Body: "Private text", ConversationID: &id, Actor: &store.UserCard{FirstName: "Сервис SocialNet"}})
	if strings.Contains(p.Body, "Private") || p.URL != "/im/13" || p.Type != "admin_service" {
		t.Fatalf("unsafe push: %+v", p)
	}
}

func TestAdminNotificationBatchRevocationAndWorkers(t *testing.T) {
	srv, admin, anna, bob, reg := setupWallet(t)
	otherAdmin := reg("otheradmin")
	if err := setTestRole(t, srv, otherAdmin.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	key := "1ef912c8-d671-4997-a894-7f3c12bab031"
	payload := map[string]any{"request_id": key, "kind": "service", "body": "Cancelled", "user_ids": []int64{anna.ID, bob.ID}}
	admin.req("POST", p("/admin/notifications"), payload, 202)
	// Even another admin cannot inspect the first admin's private batch.
	otherAdmin.req("GET", p("/admin/notifications/%s", key), nil, 404)
	if err := setTestRole(t, srv, admin.ID, "user"); err != nil {
		t.Fatal(err)
	}
	if ds, err := srv.store.ProcessAdminNotificationBatch(t.Context()); err != nil || len(ds) != 0 {
		t.Fatalf("revoked admin delivered: %v %v", ds, err)
	}
	b, err := srv.store.AdminNotificationBatch(t.Context(), admin.ID, key)
	if err != nil || b.Status != "cancelled" || b.Processed != 0 {
		t.Fatalf("revocation state: %+v %v", b, err)
	}
	for i := 0; i < 2; i++ {
		payload["request_id"] = fmt.Sprintf("1ef912c8-d671-4997-a894-7f3c12bab04%d", i)
		payload["body"] = "Concurrent workers"
		otherAdmin.req("POST", p("/admin/notifications"), payload, 202)
	}
	var wg sync.WaitGroup
	errs := make(chan error, 6)
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := srv.store.ProcessAdminNotificationBatch(t.Context()); errs <- err }()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	for _, user := range []*tuser{anna, bob} {
		ns := items(user.req("GET", p("/notifications"), nil, 200))
		if len(ns) != 2 {
			t.Fatalf("worker duplicate/loss for %s: %d", user.Username, len(ns))
		}
		for _, n := range ns {
			if n.(map[string]any)["body"] != "Concurrent workers" {
				t.Fatal("cancelled message delivered")
			}
		}
	}
}

func TestAdminNotificationEmail(t *testing.T) {
	srv, admin, anna, bob, _ := setupWallet(t)
	ctx := t.Context()
	if _, err := srv.store.Pool().Exec(ctx, `UPDATE users SET email_verified_at=NULL WHERE id=$1`, bob.ID); err != nil {
		t.Fatal(err)
	}
	path := p("/admin/users/%d/notifications", anna.ID)
	req := map[string]any{"request_id": "1ef912c8-d671-4997-a894-7f3c12bab088", "kind": "team", "body": "Test notice"}
	if admin.req("POST", path, req, 201)["email_queued"] != false {
		t.Fatal("email must be opt in")
	}
	req["send_email"] = true
	admin.req("POST", path, req, 409)
	req["request_id"] = "1ef912c8-d671-4997-a894-7f3c12bab089"
	anna.req("POST", path, req, 403)
	for _, status := range []int{201, 200} {
		if admin.req("POST", path, req, status)["email_queued"] != true {
			t.Fatal("receipt")
		}
	}
	if n, e := srv.DeliverMail(ctx); e != nil || n != 1 {
		t.Fatalf("expected one message: %d %v", n, e)
	}
	req["user_ids"] = []int64{anna.ID, bob.ID, anna.ID}
	req["request_id"] = "1ef912c8-d671-4997-a894-7f3c12bab090"
	admin.req("POST", p("/admin/notifications"), req, 202)
	if ds, e := srv.store.ProcessAdminNotificationBatch(ctx); e != nil || len(ds) != 2 {
		t.Fatalf("delivery %d %v", len(ds), e)
	}
	b := admin.req("GET", p("/admin/notifications/%s", req["request_id"]), nil, 200)
	if b["email_queued"] != float64(1) || b["processed"] != float64(2) || b["send_email"] != true {
		t.Fatal(b)
	}
	req["send_email"] = false
	admin.req("POST", p("/admin/notifications"), req, 409)
	if _, e := srv.store.Pool().Exec(ctx, `UPDATE users SET email_verified_at=NULL WHERE id=$1`, anna.ID); e != nil {
		t.Fatal(e)
	}
	if n, e := srv.DeliverMail(ctx); e != nil || n != 0 {
		t.Fatalf("stale address: %d %v", n, e)
	}
}
