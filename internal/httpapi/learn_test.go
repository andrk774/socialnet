package httpapi

import (
	"strings"
	"testing"
	"time"
)

func TestLearnLimits(t *testing.T) {
	now := time.Now().UTC()
	p := learnProfile{Lessons: map[string]learnLesson{}, Days: []string{now.Format(time.DateOnly)}, Words: []string{"Read"}}
	if !p.valid(now) {
		t.Fatal("expected valid profile")
	}
	for _, w := range []string{"", "reAd", "line\nbreak", "abc\x00", strings.Repeat("a", 81)} {
		p.Words = []string{"Read", w}
		if p.valid(now) {
			t.Errorf("accepted %q", w)
		}
	}
	p.Words = []string{}
	for _, d := range []string{"2025-02-30", now.AddDate(0, 0, 7).Format(time.DateOnly), p.Days[0]} {
		q := p
		q.Days = append(p.Days, d)
		if q.valid(now) {
			t.Error(d)
		}
	}
	p.Lessons["rag"] = learnLesson{Day: p.Days[0], Level: 5}
	if p.valid(now) {
		t.Fatal("unexpected level")
	}
}

func TestLearnSync(t *testing.T) {
	ts, server, _ := setupFull(t, 1000)
	path := p("/users/me/learn")
	if code, _ := newClient(t, ts.URL).do("GET", path, "", nil); code != 401 {
		t.Fatalf("guest HTTP %d", code)
	}
	alice, bob := register(t, ts, "learn_alice"), register(t, ts, "learn_bob")
	exec := func(query string) {
		t.Helper()
		if _, err := server.store.Pool().Exec(t.Context(), query, alice.ID, bob.ID); err != nil {
			t.Fatal(err)
		}
	}
	get := func(u *tuser) map[string]any { return u.req("GET", path, nil, 200) }
	a := get(alice)
	if int64(a["owner"].(float64)) != alice.ID || a["revision"] != float64(0) {
		t.Fatal(a)
	}
	date := time.Now().UTC().Format(time.DateOnly)
	doc := learnSnapshot{Owner: alice.ID, Profile: learnProfile{
		Lessons: map[string]learnLesson{"ai-rag": {Best: 3, Level: 1, Day: date}},
		Words:   []string{"example"}, Days: []string{date}, Team: true,
	}}
	bob.req("PUT", path, doc, 403)
	alice.req("PUT", path, doc, 200)
	alice.req("PUT", path, doc, 409)
	b := get(bob)
	if len(b["profile"].(map[string]any)["words"].([]any)) != 0 || b["friendDays"] != float64(0) {
		t.Fatal("private progress disclosed")
	}
	exec("INSERT INTO follows(follower_id,followee_id) VALUES($1,$2)")
	other := learnSnapshot{Owner: bob.ID, Profile: learnProfile{Lessons: map[string]learnLesson{}, Words: []string{}, Days: []string{}, Team: true}}
	if bob.req("PUT", path, other, 200)["friendDays"] != float64(0) {
		t.Fatal("one-way follow counted")
	}
	exec("INSERT INTO follows(follower_id,followee_id) VALUES($2,$1)")
	if get(bob)["friendDays"] != float64(1) {
		t.Fatal("missing contribution")
	}
	exec("INSERT INTO blocks(blocker_id,blocked_id) VALUES($1,$2)")
	if get(bob)["friendDays"] != float64(0) {
		t.Fatal("blocked account counted")
	}
	exec("DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2")
	doc.Revision = 1
	doc.Profile.Team = false
	if alice.req("PUT", path, doc, 200)["revision"] != float64(2) || get(bob)["friendDays"] != float64(0) {
		t.Fatal("opt out failed")
	}
	alice.req("PUT", path, doc, 409)
	doc.Profile.Words = []string{"bad\nline"}
	alice.req("PUT", path, doc, 422)
	if _, err := server.store.Pool().Exec(t.Context(), "DELETE FROM users WHERE id=$1", alice.ID); err != nil {
		t.Fatal(err)
	}
	var exists bool
	if err := server.store.Pool().QueryRow(t.Context(), "SELECT EXISTS(SELECT 1 FROM learn_profiles WHERE user_id=$1)", alice.ID).Scan(&exists); err != nil || exists {
		t.Fatal("account deletion did not cascade", err)
	}
}
