package httpapi

import (
	"testing"
	"time"
)

func TestKnownMinorProtectsSectionsMessagesAndDating(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	viewer := register(t, ts, "adultfixture")
	person := register(t, ts, "youngerfixture")
	friend := register(t, ts, "mutualfixture")
	befriend(t, person, friend)
	befriend(t, viewer, friend)
	dating := map[string]any{"birth_date": "1998-01-01", "city": "Казань", "bio": "Тест", "interests": "спорт", "visible": true}
	viewer.req("PUT", p("/dating/me"), dating, 204)
	person.req("PUT", p("/dating/me"), dating, 204)
	if len(items(viewer.req("GET", p("/dating"), nil, 200))) != 1 {
		t.Fatal("missing eligible profile")
	}
	person.req("PUT", p("/users/me/profile-sections/education"), map[string]any{"items": []map[string]string{{"name": "SchoolFixture", "class": "7"}}, "visibility": "everyone", "revision": 0}, 200)
	person.req("PATCH", p("/users/me/privacy"), map[string]any{"online_visibility": "only_me"}, 200)
	date := time.Now().UTC().AddDate(-16, 0, 0).Format(time.DateOnly)
	person.req("PUT", p("/users/me/profile-sections/profile"), map[string]any{"fields": map[string]string{"birth_date": date}, "visibility": "everyone", "revision": 0}, 200)
	priv := person.req("GET", p("/users/me"), nil, 200)["privacy"].(map[string]any)
	if priv["profile_visibility"] != "friends" || priv["online_visibility"] != "only_me" || priv["searchable"] != false || priv["message_privacy"] == "everyone" {
		t.Fatalf("privacy %v", priv)
	}
	person.req("PATCH", p("/users/me/privacy"), map[string]any{"searchable": true}, 403)
	viewer.req("GET", p("/users/%d/profile-sections", person.ID), nil, 403)
	if len(items(friend.req("GET", p("/users/%d/profile-sections", person.ID), nil, 200))) != 2 {
		t.Fatal("mutual friend's data missing")
	}
	person.req("GET", p("/dating"), nil, 403)
	person.req("POST", p("/dating/boost"), nil, 403)
	person.req("PUT", p("/dating/me"), dating, 403)
	if len(items(viewer.req("GET", p("/dating"), nil, 200))) != 0 {
		t.Fatal("ineligible profile in dating")
	}
	viewer.req("POST", p("/dating/%d/like", person.ID), map[string]any{"kind": "like"}, 404)
	// Also protect a legacy account whose stored privacy was public.
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE users SET searchable=true,profile_visibility='everyone',friends_visibility='everyone',message_privacy='everyone' WHERE id=$1`, person.ID); err != nil {
		t.Fatal(err)
	}
	if len(items(viewer.req("GET", p("/users/%d/profile-sections", person.ID), nil, 200))) != 0 {
		t.Fatal("sections visible on legacy profile")
	}
	for _, url := range []string{"/friends/suggestions", "/search?type=users&school=SchoolFixture", "/search?type=users&q=youngerfixture"} {
		if len(items(viewer.req("GET", p("%s", url), nil, 200))) != 0 {
			t.Fatal("disclosure via " + url)
		}
	}
	viewer.req("POST", p("/users/%d/messages", person.ID), map[string]string{"body": "hello"}, 403)
	friend.req("POST", p("/users/%d/messages", person.ID), map[string]string{"body": "hello"}, 201)
}

func TestKnownMinorAccountDateAndBoundary(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	person := register(t, ts, "agerange")
	check := func(days int, restricted bool) {
		t.Helper()
		if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE users SET birthday=((now() AT TIME ZONE 'UTC')::date-interval '18 years')::date+$2::int WHERE id=$1`, person.ID, days); err != nil {
			t.Fatal(err)
		}
		if got, err := srv.store.KnownMinor(t.Context(), person.ID); err != nil || got != restricted {
			t.Fatalf("known minor=%t %v", got, err)
		}
	}
	check(1, true)
	person.req("PUT", p("/users/me/profile-sections/profile"), map[string]any{"fields": map[string]string{"birth_date": "1998-02-01"}, "revision": 0, "visibility": "everyone"}, 200)
	person.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "everyone"}, 403)
	check(0, false)
	if got := person.req("GET", p("/users/me"), nil, 200)["privacy"].(map[string]any)["profile_visibility"]; got == "everyone" {
		t.Fatal("profile auto-published on reaching 18")
	}
	person.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "everyone"}, 200)
}
