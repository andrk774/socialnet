package httpapi

import (
	"socialnet/internal/store"
	"testing"
)

func TestAdminLogViewsKeepEvidence(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	admin, other, user := register(t, ts, "admin"), register(t, ts, "other"), register(t, ts, "user")
	pool := srv.store.Pool()
	if _, err := pool.Exec(t.Context(), `UPDATE users SET role='admin' WHERE id IN ($1,$2)`, admin.ID, other.ID); err != nil {
		t.Fatal(err)
	}
	for _, id := range []int64{admin.ID, other.ID} {
		if err := srv.store.BootstrapStaff(t.Context(), id, "admin"); err != nil {
			t.Fatal(err)
		}
	}
	user.req("POST", p("/admin/audit/clear"), nil, 403)
	user.req("GET", p("/admin/security-events"), nil, 403)
	user.req("POST", p("/admin/security-events/clear"), nil, 403)
	if err := srv.store.AppendAudit(t.Context(), store.AuditEntry{ActorID: admin.ID, ActorRole: "admin", Action: "test.old", Status: 200}); err != nil {
		t.Fatal(err)
	}
	var last int64
	if err := pool.QueryRow(t.Context(), `SELECT max(id) FROM audit_log`).Scan(&last); err != nil {
		t.Fatal(err)
	}
	admin.req("POST", p("/admin/audit/clear"), nil, 204)
	visible, err := srv.store.VisibleAuditLog(t.Context(), admin.ID, 0, 0, 100, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range visible {
		if e.ID <= last {
			t.Fatal("old entry still visible")
		}
	}
	archive, err := srv.store.VisibleAuditLog(t.Context(), admin.ID, 0, 0, 100, true)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, e := range archive {
		found = found || e.ID == last
	}
	if !found {
		t.Fatal("evidence missing from archive")
	}
	otherView, err := srv.store.VisibleAuditLog(t.Context(), other.ID, 0, 0, 100, false)
	if err != nil {
		t.Fatal(err)
	}
	found = false
	for _, e := range otherView {
		found = found || e.ID == last
	}
	if !found {
		t.Fatal("another administrator view affected")
	}
	if _, broken, err := srv.store.VerifyAudit(t.Context()); err != nil || broken != 0 {
		t.Fatalf("audit damaged: %d %v", broken, err)
	}
	if len(items(admin.req("GET", p("/admin/security-events"), nil, 200))) == 0 {
		t.Fatal("security list empty before clear")
	}
	admin.req("POST", p("/admin/security-events/clear"), nil, 204)
	if len(items(admin.req("GET", p("/admin/security-events"), nil, 200))) != 0 {
		t.Fatal("security events still visible")
	}
	var retained int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM security_events WHERE cleared_at IS NOT NULL`).Scan(&retained); err != nil || retained == 0 {
		t.Fatal("security evidence deleted", err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO security_events(user_id,type) VALUES ($1,'login')`, user.ID); err != nil {
		t.Fatal(err)
	}
	if len(items(admin.req("GET", p("/admin/security-events"), nil, 200))) != 1 {
		t.Fatal("new events hidden")
	}
}

func TestFederatedPasswordReturnsGuidanceNot500(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	user := register(t, ts, "user")
	before := user.req("GET", p("/users/me/security-methods"), nil, 200)
	if before["local_password"] != true {
		t.Fatal("local auth not detected")
	}
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE users SET password_hash='!oidc-only' WHERE id=$1`, user.ID); err != nil {
		t.Fatal(err)
	}
	after := user.req("GET", p("/users/me/security-methods"), nil, 200)
	if after["local_password"] != false {
		t.Fatal("OIDC-only auth not detected")
	}
	user.req("POST", p("/users/me/2fa/setup"), map[string]any{"password": "not-a-local-password"}, 403)
	var pending bool
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT totp_secret_enc IS NOT NULL FROM users WHERE id=$1`, user.ID).Scan(&pending); err != nil || pending {
		t.Fatal("unauthorized TOTP change", err)
	}
}
