package httpapi

import (
	"socialnet/internal/store"
	"testing"
)

func TestStudioClips(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "artist"), register(t, ts, "partner"), register(t, ts, "curious")
	pool := s.store.Pool()
	ctx := t.Context()
	var v string
	if err := pool.QueryRow(ctx, `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience,mp4) VALUES($1,'clip','ready',20,'\x00','everyone','360p') RETURNING id::text`, a.ID).Scan(&v); err != nil {
		t.Fatal(err)
	}
	if _, err := s.store.Follow(ctx, b.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.store.Follow(ctx, a.ID, b.ID); err != nil {
		t.Fatal(err)
	}
	id := idOf(a.req("POST", p("/posts"), map[string]any{"text": "New", "video_ids": []string{v}, "trial": true}, 201))
	if len(items(b.req("GET", p("/clips"), nil, 200))) != 0 || len(items(c.req("GET", p("/clips"), nil, 200))) != 1 {
		t.Fatal("trial distribution")
	}
	act := func(u *tuser, action string, n int, want int) {
		u.req("POST", p("/studio"), map[string]any{"action": action, "post_id": id, "username": b.Username, "video_id": v, "percent": n}, want)
	}
	act(b, "publish", 0, 404)
	act(c, "progress", 95, 204)
	act(c, "progress", 25, 204)
	for _, seconds := range [][]int{{1, 2, 4}, {2, 5, 20}} {
		c.req("POST", p("/studio"), map[string]any{"action": "progress", "post_id": id, "video_id": v, "percent": 25, "played_seconds": seconds}, 204)
	}
	if _, err := s.store.Follow(ctx, c.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	report := a.req("GET", p("/studio"), nil, 200)["posts"].([]any)[0].(map[string]any)["clips"].([]any)[0].(map[string]any)
	seconds := report["seconds"].([]any)
	if len(seconds) != 20 || seconds[1] != float64(1) || seconds[2] != float64(0) || seconds[19] != float64(1) {
		t.Fatal(seconds)
	}
	for _, key := range []string{"plays", "finish", "converted", "measured"} {
		if report[key] != float64(1) {
			t.Fatal(report)
		}
	}
	act(a, "publish", 0, 204)
	act(a, "invite", 0, 204)
	act(c, "accept", 0, 404)
	if len(b.req("GET", p("/studio"), nil, 200)["invites"].([]any)) != 1 {
		t.Fatal("no invitation")
	}
	act(b, "accept", 0, 204)
	if len(items(c.req("GET", p("/users/%d/posts", b.ID), nil, 200))) != 1 {
		t.Fatal("wall")
	}
	act(b, "leave", 0, 204)
	if len(items(c.req("GET", p("/users/%d/posts", b.ID), nil, 200))) != 0 {
		t.Fatal("partner left")
	}
	var product int64
	if err := pool.QueryRow(ctx, `INSERT INTO market_products(seller_id,title,category,price,stock) VALUES($1,'Cup','Home',100,10) RETURNING id`, a.ID).Scan(&product); err != nil {
		t.Fatal(err)
	}
	link := map[string]any{"action": "product", "post_id": id, "product_id": product}
	b.req("POST", p("/studio"), link, 404)
	a.req("POST", p("/studio"), link, 204)
	if c.req("GET", p("/posts/%d", id), nil, 200)["studio"].(map[string]any)["product"] == nil {
		t.Fatal("no product")
	}
}
func TestStudioGroup(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	ctx := t.Context()
	a, b, c := register(t, ts, "manager"), register(t, ts, "applicant"), register(t, ts, "outsider")
	id := idOf(a.req("POST", p("/communities"), map[string]any{"name": "Team", "slug": "team", "visibility": "closed"}, 201))
	rule := map[string]any{"action": "rules", "community_id": id, "links": true, "words": "spam", "city": "Миасс", "auto_days": 7, "price": 5}
	b.req("POST", p("/studio"), rule, 404)
	a.req("POST", p("/studio"), rule, 204)
	c.req("POST", p("/communities/%d/join", id), nil, 202)
	if _, err := s.store.Pool().Exec(ctx, "UPDATE users SET email_verified_at=now(),created_at=now()-interval '8 days' WHERE id=$1", b.ID); err != nil {
		t.Fatal(err)
	}
	b.req("POST", p("/communities/%d/join", id), nil, 200)
	post := idOf(a.req("POST", p("/posts"), map[string]any{"text": "Group post", "community_id": id}, 201))
	b.req("POST", p("/posts/%d/comments", post), map[string]any{"text": "SPAM!"}, 422)
	b.req("POST", p("/posts/%d/comments", post), map[string]any{"text": "https://example.org"}, 422)
	b.req("POST", p("/posts/%d/comments", post), map[string]any{"text": "OK"}, 201)
	panel := p("/studio?panel=1&community=%d", id)
	c.req("GET", panel, nil, 404)
	a.req("POST", p("/studio"), map[string]any{"action": "note", "community_id": id, "body": "Bonus"}, 204)
	if b.req("GET", panel, nil, 200)["notes"] != nil {
		t.Fatal("unpaid access")
	}
	if _, err := s.store.AdminAdjustBalance(ctx, a.ID, b.ID, 20, false, "test", "balance"); err != nil {
		t.Fatal(err)
	}
	pass := map[string]any{"action": "pass", "community_id": id, "price": 6, "key": "ff123456-1234-4e21-8200-000000000001"}
	b.req("POST", p("/studio"), pass, 409)
	pass["price"] = 5
	b.req("POST", p("/studio"), pass, 204)
	b.req("POST", p("/studio"), pass, 204)
	if n, err := s.store.Balance(ctx, store.UserAccount(b.ID)); err != nil || n != 15 {
		t.Fatal(n, err)
	}
	if b.req("GET", panel, nil, 200)["notes"] == nil {
		t.Fatal("paid access")
	}
	a.req("GET", p("/studio?community=%d&area=abc", id), nil, 200)
}
