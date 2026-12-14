package httpapi

import (
	"net/url"
	"testing"
	"time"
)

func TestPeopleFilters(t *testing.T) {
	ts := setup(t, 1000)
	viewer, person, stranger := register(t, ts, "viewer"), register(t, ts, "person"), register(t, ts, "stranger")
	befriend(t, viewer, person)
	person.req("PATCH", p("/users/me"), map[string]any{"city": "Казань"}, 200)
	section := func(name string, fields map[string]string, entries []map[string]string, visibility string, revision int) {
		person.req("PUT", p("/users/me/profile-sections/"+name), map[string]any{"fields": fields, "items": entries, "visibility": visibility, "revision": revision}, 200)
	}
	profile := map[string]string{"gender": "Женский", "birth_date": time.Now().AddDate(-30, 0, 0).Format("2006-01-02"), "family_status": "В отношениях"}
	section("profile", profile, nil, "friends", 0)
	section("career", nil, []map[string]string{{"name": "Mango Studio"}}, "friends", 0)
	section("education", nil, []map[string]string{{"kind": "Высшее", "name": "КФУ", "city": "Казань", "graduation_year": "2020"}, {"kind": "Среднее и дополнительное", "name": "Школа", "city": "Москва", "graduation_year": "2014"}}, "friends", 0)
	params := url.Values{"type": {"users"}, "city": {"Казань"}, "gender": {"Женский"}, "age_from": {"30"}, "age_to": {"30"}, "work": {"Mango"}, "education": {"Высшее"}, "school": {"КФУ"}, "school_city": {"Казань"}, "graduation_year": {"2020"}, "family": {"В отношениях"}, "friends_only": {"true"}}
	search := func(v url.Values) string { return p("/search?") + v.Encode() }
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 1 || got[0].(map[string]any)["id"] != float64(person.ID) {
		t.Fatalf("combined filters: %v", got)
	}
	for _, q := range []url.Values{
		{"type": {"users"}, "username": {" @PERSON "}},
		{"type": {"users"}, "q": {"p"}, "city": {"Казань"}},
		{"type": {"users"}, "q": {"@person"}},
	} {
		if got := items(viewer.req("GET", search(q), nil, 200)); len(got) != 1 || got[0].(map[string]any)["id"] != float64(person.ID) {
			t.Fatalf("handle/short query %v: %v", q, got)
		}
	}
	viewer.req("GET", p("/search?type=users&q=p"), nil, 400)
	params.Del("friends_only")
	if got := items(stranger.req("GET", search(params), nil, 200)); len(got) != 0 {
		t.Fatal("private sections affect stranger's results")
	}
	params.Set("school_city", "Москва")
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 0 {
		t.Fatal("education fields must match the same entry")
	}
	params.Set("school_city", "Казань")
	params.Set("with_photo", "true")
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 0 {
		t.Fatal("missing photo matched")
	}
	params.Del("with_photo")
	params.Set("age_from", "31")
	viewer.req("GET", search(params), nil, 400)
	params.Set("age_from", "-1")
	viewer.req("GET", search(params), nil, 400)
	params.Set("age_from", "30")
	section("profile", profile, nil, "only_me", 1)
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 0 {
		t.Fatal("only_me profile section leaked")
	}
	section("profile", profile, nil, "friends", 2)
	person.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "only_me"}, 200)
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 0 {
		t.Fatal("closed profile matched detailed filters")
	}
	person.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "everyone", "searchable": false}, 200)
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 0 {
		t.Fatal("hidden search profile matched")
	}
	params.Set("friends_only", "true")
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 1 {
		t.Fatal("known friend should remain in own friend list")
	}
	person.req("POST", p("/users/%d/block", viewer.ID), nil, 204)
	if got := items(viewer.req("GET", search(params), nil, 200)); len(got) != 0 {
		t.Fatal("blocked user matched")
	}
}

func TestPeopleProfileFieldsValidation(t *testing.T) {
	ts := setup(t, 1000)
	a := register(t, ts, "alice")
	for _, fields := range []map[string]string{{"birth_date": "2024-02-31"}, {"birth_date": "2099-01-01"}, {"gender": "unknown"}} {
		a.req("PUT", p("/users/me/profile-sections/profile"), map[string]any{"fields": fields, "visibility": "everyone", "revision": 0}, 422)
	}
}
