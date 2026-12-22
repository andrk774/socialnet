package httpapi

import (
	"io"
	"log/slog"
	"testing"
)

func TestSearchHistoryConsent(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	owner, other := register(t, ts, "saved_search"), register(t, ts, "second_search")
	endpoint := p("/search/history")
	submit := func(q string, code int) { owner.req("POST", endpoint, map[string]any{"query": q}, code) }
	count := func(want int) {
		t.Helper()
		if got := len(items(owner.req("GET", endpoint, nil, 200))); got != want {
			t.Fatalf("items %d, want %d", got, want)
		}
	}
	if owner.req("GET", p("/users/me"), nil, 200)["search_history_enabled"] != true {
		t.Fatal("new account should have history enabled")
	}
	submit("first search", 204)
	other.req("POST", endpoint, map[string]any{"query": "second search"}, 204)
	owner.req("DELETE", endpoint, nil, 204)
	count(0)
	if len(items(other.req("GET", endpoint, nil, 200))) != 1 {
		t.Fatal("clearing history affected another account")
	}
	other.req("DELETE", endpoint, nil, 204)
	submit("can still save", 204)
	count(1)
	owner.req("PUT", endpoint, map[string]any{"enabled": false}, 204)
	if owner.req("GET", p("/users/me"), nil, 200)["search_history_enabled"] != false {
		t.Fatal("opt-out overwritten")
	}
	submit("disabled", 204)
	count(0)
	owner.req("PUT", endpoint, map[string]any{}, 422)
	owner.req("PUT", endpoint, map[string]any{"enabled": true}, 204)
	if owner.req("GET", p("/users/me"), nil, 200)["search_history_enabled"] != true {
		t.Fatal("opt-in missing")
	}
	owner.req("GET", p("/search?q=demo&type=all"), nil, 200)
	submit("x", 422)
	owner.req("POST", endpoint, map[string]any{"query": "not mine", "user_id": other.ID}, 400)
	count(0)
	_, err := s.store.Pool().Exec(t.Context(), `INSERT INTO search_history(user_id,query) SELECT $1,'old' FROM generate_series(1,100)`, owner.ID)
	if err != nil {
		t.Fatal(err)
	}
	submit("  поход  ", 204)
	count(100)
	if row := items(owner.req("GET", endpoint, nil, 200))[0].(map[string]any); row["query"] != "поход" {
		t.Fatal("order or trim")
	}
	if len(items(other.req("GET", endpoint, nil, 200))) != 0 {
		t.Fatal("history leaked")
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE search_history SET created_at=now()-interval '31 days' WHERE user_id=$1`, owner.ID); err != nil {
		t.Fatal(err)
	}
	count(0)
	submit("new", 204)
	owner.req("PUT", endpoint, map[string]any{"enabled": false}, 204)
	owner.req("PUT", endpoint, map[string]any{"enabled": true}, 204)
	count(0)
	var n int
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM search_history WHERE user_id=$1`, owner.ID).Scan(&n); err != nil || n != 0 {
		t.Fatal("opt-out did not erase history", err)
	}
}

func TestStaffSearchHistory(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	boss, staff, subject, other := register(t, ts, "boss_search"), register(t, ts, "staff_search"), register(t, ts, "subject_search"), register(t, ts, "other_search")
	if err := setTestRole(t, s, boss.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	for _, u := range []*tuser{subject, other} {
		u.req("PUT", p("/search/history"), map[string]any{"enabled": true}, 204)
		u.req("POST", p("/search/history"), map[string]any{"query": "private" + jsonNumber(u.ID)}, 204)
	}
	open := p("/staff/private/reviews")
	body := map[string]any{"scope": "search", "reason": "Проверка обращения 101", "subject_id": subject.ID}
	boss.req("POST", open, body, 403)
	grant := func(revision int, keys ...string) {
		boss.req("PUT", p("/staff/users/%d/permissions", staff.ID), map[string]any{"permissions": keys, "revision": revision, "reason": "Проверка обращения 101"}, 200)
	}
	grant(0, "users.read", "private.search.read")
	staff.req("POST", open, body, 403)
	if err := s.store.SetRole(t.Context(), staff.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	grant(1, "private.search.read")
	staff.req("POST", open, body, 403)
	grant(2, "users.read", "private.search.read")
	staff.req("POST", open, map[string]any{"scope": "search", "reason": "test", "subject_id": subject.ID}, 422)
	review := staff.req("POST", open, body, 201)
	base := p("/staff/private/reviews/%s", review["id"])
	data := items(staff.req("GET", base+"/search", nil, 200))
	if len(data) != 1 || data[0].(map[string]any)["query"] != "private"+jsonNumber(subject.ID) {
		t.Fatal("unexpected results")
	}
	other.req("GET", base+"/search", nil, 403)
	staff.req("GET", base+"/photos", nil, 403)
	var n int
	err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM audit_log WHERE actor_id=$1 AND action='staff.private.search' AND details->>'subject_id'=$2 AND details->>'count'='1' AND details->>'reason'=$3 AND details::text NOT LIKE '%private%'`, staff.ID, jsonNumber(subject.ID), body["reason"]).Scan(&n)
	if err != nil || n != 1 {
		t.Fatal("audit", n, err)
	}
	grant(3, "users.read")
	staff.req("GET", base+"/search", nil, 403)
	grant(4, "users.read", "private.search.read")
	staff.req("GET", base+"/search", nil, 404)
	base = p("/staff/private/reviews/%s", staff.req("POST", open, body, 201)["id"])
	if _, err := s.store.Pool().Exec(t.Context(), `CREATE FUNCTION reject_search_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$; CREATE TRIGGER reject_search_audit BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION reject_search_audit()`); err != nil {
		t.Fatal(err)
	}
	s.log = slog.New(slog.NewTextHandler(io.Discard, nil))
	if _, ok := staff.req("GET", base+"/search", nil, 500)["items"]; ok {
		t.Fatal("results released despite failed audit")
	}
}

func TestQuickSearch(t *testing.T) {
	ts := setup(t, 1000)
	viewer, target := register(t, ts, "quick_viewer"), register(t, ts, "quick_target")
	check := func(want string) {
		t.Helper()
		res := viewer.req("GET", p("/search?type=quick&q=quick_target"), nil, 200)
		users := res["users"].([]any)
		if len(users) != 1 || users[0].(map[string]any)["status"] != want || res["communities"] == nil {
			t.Fatalf("quick results %v", res)
		}
	}
	check("none")
	viewer.req("POST", p("/users/%d/friend", target.ID), nil, 200)
	check("request_sent")
	target.req("POST", p("/users/%d/friend", viewer.ID), nil, 200)
	check("friends")
	if len(items(viewer.req("GET", p("/search/history"), nil, 200))) != 0 {
		t.Fatal("autocomplete stored an unsubmitted query")
	}
}

func TestSearchStatistics(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	boss, other := register(t, ts, "search_stats_admin"), register(t, ts, "search_stats_other")
	if err := setTestRole(t, s, boss.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	const path = "/api/v1/staff/search/statistics"
	other.req("GET", path, nil, 403)
	boss.req("GET", path+"?user_id=1", nil, 400)
	for i := 0; i < 5; i++ {
		person := register(t, ts, "stats_fixture_"+jsonNumber(int64(i)))
		person.req("POST", p("/search/history"), map[string]any{"query": "пример"}, 204)
		if i == 0 {
			for j := 0; j < 6; j++ {
				person.req("POST", p("/search/history"), map[string]any{"query": "пример"}, 204)
			}
		}
		out := boss.req("GET", path, nil, 200)
		if len(out) != 3 {
			t.Fatalf("extra fields: %v", out)
		}
		if i < 4 && (out["suppressed"] != true || out["accounts_min"] != float64(0) || out["searches_min"] != float64(0)) {
			t.Fatal("small group", out)
		}
		if i == 4 && (out["suppressed"] != false || out["accounts_min"] != float64(5) || out["searches_min"] != float64(10)) {
			t.Fatal("rounded totals", out)
		}
	}
}
