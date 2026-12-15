package httpapi

import (
	"fmt"
	"socialnet/internal/store"
	"testing"
)

func TestAudiencePrivacyCohorts(t *testing.T) {
	s, admin, a, b, _ := setupWallet(t)
	pool := s.store.Pool()
	ctx := t.Context()
	qs := func(query string, args ...any) {
		t.Helper()
		if _, e := pool.Exec(ctx, query, args...); e != nil {
			t.Fatal(e)
		}
	}
	card := p(fmt.Sprintf("/admin/users/%d/audience", a.ID))
	a.req("GET", card, nil, 403)
	a.req("GET", p("/admin/audience"), nil, 403)
	admin.req("GET", p("/admin/audience?days=8"), nil, 422)
	qs("UPDATE users SET created_at=now()-interval '31 days',birthday=(now() AT TIME ZONE 'UTC')::date-interval '23 years',profile_visibility='everyone' WHERE id=$1", a.ID)
	qs(`INSERT INTO user_profile_sections(user_id,section,visibility,fields) VALUES ($1,'profile','everyone','{"gender":"Женский"}'),($1,'contacts','only_me','{"city":"Secret"}') ON CONFLICT(user_id,section) DO UPDATE SET visibility=excluded.visibility,fields=excluded.fields`, a.ID)
	qs(`INSERT INTO product_events(user_id,event,bucket) SELECT $1,'session',date_trunc('hour',now())-make_interval(days=>i) FROM unnest(array[31,30,24,1]) i ON CONFLICT DO NOTHING`, a.ID)
	if err := s.store.AppendAudit(ctx, store.AuditEntry{ActorID: admin.ID, ActorRole: "admin", Action: "POST /api/v1/admin/users/{id}/role", Target: fmt.Sprintf("/api/v1/admin/users/%d/role", a.ID), Status: 200, IP: "127.0.0.1"}); err != nil {
		t.Fatal(err)
	}
	a.req("POST", p("/users/me/screen-minute"), map[string]any{"platform": "Android", "section": "URL"}, 422)
	m := map[string]any{"platform": "Android", "section": "music", "model": "Pixel", "os": "Android 15", "version": "0.2.14"}
	for i := 0; i < 2; i++ {
		a.req("POST", p("/users/me/screen-minute"), m, 204)
	}
	result := admin.req("GET", p("/admin/audience?days=7"), nil, 200)
	if result["reporters"] != float64(1) || result["mean_minutes"] != float64(1) || len(result["series"].([]any)) != 7 {
		t.Fatal(result)
	}
	for _, item := range result["retention"].([]any) {
		r := item.(map[string]any)
		if r["n"] == float64(30) && r["returned"] != float64(1) {
			t.Fatal(result)
		}
	}
	d := admin.req("GET", card, nil, 200)
	if d["age"] != float64(23) || d["gender"] != "Женский" || d["city"] == "Secret" || len(d["devices"].([]any)) != 1 || len(d["actions"].([]any)) < 1 || len(d["activity"].([]any)) != 30 {
		t.Fatal(d)
	}
	other := admin.req("GET", p(fmt.Sprintf("/admin/users/%d/audience", b.ID)), nil, 200)
	if len(other["devices"].([]any)) != 0 {
		t.Fatal("different user")
	}
}
