package httpapi

import "testing"

func TestViewAdjustmentPermissionsAndAnalytics(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	admin, reader := register(t, ts, "viewadmin"), register(t, ts, "viewreader")
	pool := s.store.Pool()
	var id int64
	if e := pool.QueryRow(t.Context(), `INSERT INTO posts(author_id,text) VALUES($1,'Counter test') RETURNING id`, admin.ID).Scan(&id); e != nil {
		t.Fatal(e)
	}
	endpoint := p("/admin/view-counts/post/%d", id)
	reader.req("GET", endpoint, nil, 403)
	reader.req("PUT", endpoint, map[string]any{"adjustment": 100, "revision": 0, "reason": "Synthetic test correction"}, 403)
	if e := setTestRole(t, s, admin.ID, "admin"); e != nil {
		t.Fatal(e)
	}
	reader.req("POST", p("/posts/%d/view", id), nil, 204)
	get := admin.req("GET", endpoint, nil, 200)
	if get["actual"] != float64(1) || get["displayed"] != float64(1) {
		t.Fatal(get)
	}
	req := map[string]any{"adjustment": 100, "revision": 0, "reason": "Synthetic test correction"}
	changed := admin.req("PUT", endpoint, req, 200)
	if changed["displayed"] != float64(101) || changed["revision"] != float64(1) {
		t.Fatal(changed)
	}
	admin.req("PUT", endpoint, req, 409) // retry cannot add a second time
	shown := reader.req("GET", p("/posts/%d", id), nil, 200)
	if shown["views"] != float64(101) {
		t.Fatal(shown)
	}
	req["revision"] = 1
	req["adjustment"] = -100
	changed = admin.req("PUT", endpoint, req, 200)
	if changed["displayed"] != float64(0) {
		t.Fatal(changed)
	}
	req["revision"] = 2
	req["adjustment"] = 0
	changed = admin.req("PUT", endpoint, req, 200)
	if changed["displayed"] != float64(1) {
		t.Fatal(changed)
	}
	var actual, audits int
	if e := pool.QueryRow(t.Context(), `SELECT count(*) FROM post_views WHERE post_id=$1`, id).Scan(&actual); e != nil || actual != 1 {
		t.Fatal(actual, e)
	}
	if e := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_log WHERE action='views.adjust'`).Scan(&audits); e != nil || audits != 3 {
		t.Fatal(audits, e)
	}
	for _, bad := range []map[string]any{{"adjustment": 1000000001, "revision": 3, "reason": "Synthetic test correction"}, {"adjustment": -1000000001, "revision": 3, "reason": "Synthetic test correction"}, {"adjustment": 0, "revision": 3, "reason": "short"}, {"adjustment": 0, "reason": "Synthetic test correction"}} {
		admin.req("PUT", endpoint, bad, 422)
	}
	var video string
	if e := pool.QueryRow(t.Context(), `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256) VALUES($1,'Clip','ready',40,'\x00') RETURNING id::text`, admin.ID).Scan(&video); e != nil {
		t.Fatal(e)
	}
	req["adjustment"] = 42
	req["revision"] = 0
	admin.req("PUT", p("/admin/view-counts/clip/%s", video), req, 200)
	if row := admin.req("GET", p("/admin/view-counts/video/%s", video), nil, 200); row["displayed"] != float64(42) {
		t.Fatal(row)
	}
	if row := reader.req("POST", p("/videos/%s/view", video), nil, 200); row["views"] != float64(43) {
		t.Fatal(row)
	}
	analytics := items(admin.req("GET", p("/admin/media-analytics?kind=video"), nil, 200))
	if len(analytics) != 1 || analytics[0].(map[string]any)["count"] != float64(1) {
		t.Fatal(analytics)
	}
	if _, e := pool.Exec(t.Context(), `UPDATE posts SET audience='only_me' WHERE id=$1`, id); e != nil {
		t.Fatal(e)
	}
	if e := setTestRole(t, s, reader.ID, "admin"); e != nil {
		t.Fatal(e)
	}
	reader.req("GET", endpoint, nil, 404) // system access never grants private content access
}
