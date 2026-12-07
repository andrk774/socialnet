package httpapi

import "testing"

func TestSecurityClear(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	admin, anna, bob := register(t, ts, "admin"), register(t, ts, "anna"), register(t, ts, "bob")
	pool := srv.store.Pool()
	if _, err := pool.Exec(t.Context(), `UPDATE users SET role='admin' WHERE id=$1`, admin.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO security_events(user_id,type) VALUES ($1,'login'),($2,'login')`, anna.ID, bob.ID); err != nil {
		t.Fatal(err)
	}
	anna.req("POST", p("/admin/users/%d/security-events/clear", bob.ID), nil, 403)
	anna.req("POST", p("/admin/alerts/clear"), nil, 403)
	admin.req("POST", p("/admin/users/%d/security-events/clear", anna.ID), nil, 204)
	events, err := srv.store.SecurityEvents(t.Context(), anna.ID, 1<<62, 50)
	if err != nil || len(events) != 0 {
		t.Fatalf("cleared events: %v %v", events, err)
	}
	events, err = srv.store.SecurityEvents(t.Context(), bob.ID, 1<<62, 50)
	if err != nil || len(events) == 0 {
		t.Fatal("other user affected", err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO security_alerts(rule,subject,severity,details,window_start) VALUES ('test','test','high','{}',now())`); err != nil {
		t.Fatal(err)
	}
	admin.req("POST", p("/admin/alerts/clear"), nil, 204)
	if len(items(admin.req("GET", p("/admin/alerts?status=all"), nil, 200))) != 0 {
		t.Fatal("alerts remain")
	}
	var count int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM security_alerts WHERE cleared_at IS NOT NULL`).Scan(&count); err != nil || count != 1 {
		t.Fatal("evidence not retained", err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO security_alerts(rule,subject,severity,details,window_start) VALUES ('test','new','high','{}',now())`); err != nil {
		t.Fatal(err)
	}
	if len(items(admin.req("GET", p("/admin/alerts"), nil, 200))) != 1 {
		t.Fatal("new alert hidden")
	}

	anna.req("POST", p("/mod/alerts/clear"), nil, 403)
	anna.req("GET", p("/mod/users/%d/security-events", bob.ID), nil, 403)
	if _, err := pool.Exec(t.Context(), `UPDATE users SET role='moderator' WHERE id=$1`, anna.ID); err != nil {
		t.Fatal(err)
	}
	anna.req("GET", p("/mod/alerts"), nil, 200)
	anna.req("POST", p("/mod/alerts/clear"), nil, 204)
	anna.req("GET", p("/mod/users/%d/security-events", bob.ID), nil, 200)
	anna.req("POST", p("/mod/users/%d/security-events/clear", bob.ID), nil, 204)
	if len(items(anna.req("GET", p("/mod/users/%d/security-events", bob.ID), nil, 200))) != 0 {
		t.Fatal("moderator clear failed")
	}
	anna.req("GET", p("/admin/users"), nil, 403)
	anna.req("PUT", p("/admin/users/%d/role", bob.ID), map[string]any{"role": "admin"}, 403)
}
