package httpapi

import "testing"

func TestProfileSections(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	path := p("/users/me/profile-sections/contacts")
	v := map[string]any{"fields": map[string]string{"address": "Private address", "website": "https://example.com"}, "visibility": "only_me", "revision": 0}
	a.req("PUT", path, v, 200)
	a.req("PUT", path, v, 409)
	if len(items(b.req("GET", p("/users/%d/profile-sections", a.ID), nil, 200))) != 0 {
		t.Fatal("private contacts leaked")
	}
	v["revision"] = 1
	v["visibility"] = "everyone"
	a.req("PUT", path, v, 200)
	if len(items(b.req("GET", p("/users/%d/profile-sections", a.ID), nil, 200))) != 1 {
		t.Fatal("public contacts missing")
	}
	v["revision"] = 2
	v["fields"] = map[string]string{"website": "javascript:alert(1)"}
	a.req("PUT", path, v, 422)
	v["fields"] = map[string]string{"password": "no"}
	a.req("PUT", path, v, 422)
	b.req("PUT", p("/users/%d/profile-sections/contacts", a.ID), v, 404)
	a.req("PUT", p("/users/me/profile-sections/career"), map[string]any{"items": []map[string]string{{"name": "Company", "start_year": "2025", "end_year": "2020"}}, "visibility": "only_me", "revision": 0}, 422)
	a.req("PUT", p("/users/me/profile-sections/career"), map[string]any{"items": []map[string]string{{"name": "Company", "start_year": "2020", "end_year": "2025"}}, "visibility": "only_me", "revision": 0}, 200)
	a.req("POST", p("/users/%d/block", b.ID), nil, 204)
	b.req("GET", p("/users/%d/profile-sections", a.ID), nil, 403)
}
