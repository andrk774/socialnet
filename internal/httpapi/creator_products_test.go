package httpapi

import (
	"sync"
	"testing"
	"time"
)

func TestCreatorProducts(t *testing.T) {
	srv, admin, author, buyer, reg := setupWallet(t)
	guest := reg("guest")
	catalog := p("/creator-products")
	library := catalog + "?library=1"
	product := map[string]any{"kind": "subscription", "title": "Дневник гида", "description": "Новые заметки", "price": 30, "body": "Первый день"}
	guest.req("POST", catalog, product, 403)
	sub := idOf(author.req("POST", catalog, product, 201))
	product["kind"] = "digital"
	product["title"] = "Список снаряжения"
	product["body"] = "Палатка"
	digital := idOf(author.req("POST", catalog, product, 201))
	product["price"] = 0
	author.req("POST", catalog, product, 422)
	profile := p("/creator-products?author=%d", author.ID)
	buyer.req("GET", profile+"&library=1", nil, 422)
	buyer.req("GET", catalog+"?author=oops", nil, 422)
	cards := items(buyer.req("GET", profile, nil, 200))
	if len(cards) != 2 || cards[0].(map[string]any)["body"] != nil || cards[1].(map[string]any)["sales"] != nil {
		t.Fatalf("preview: %v", cards)
	}
	page := buyer.req("GET", profile+"&limit=1", nil, 200)
	if page["next_cursor"] != float64(digital) || idOf(items(buyer.req("GET", p("/creator-products?author=%d&before=%d", author.ID, digital), nil, 200))[0].(map[string]any)) != sub {
		t.Fatal("profile pagination")
	}
	if got := items(author.req("GET", profile, nil, 200))[0].(map[string]any)["body"]; got != "Палатка" {
		t.Fatal(got)
	}
	buy := p("/creator-products/%d/buy", sub)
	download := p("/creator-products/%d/buy", digital)
	key1 := map[string]any{"price": 30, "idempotency_key": "c6f8067c-0313-4837-b79a-53ae2b08e9a1"}
	key2 := map[string]any{"price": 30, "idempotency_key": "c6f8067c-0313-4837-b79a-53ae2b08e9a2"}
	guest.req("POST", buy, key1, 403)
	author.req("POST", buy, key1, 404)
	buyer.req("POST", buy, map[string]any{"price": 29, "idempotency_key": key1["idempotency_key"]}, 409)
	buyer.req("POST", buy, key1, 402)
	if len(items(buyer.req("GET", library, nil, 200))) != 0 {
		t.Fatal("access without payment")
	}
	mint(t, admin, buyer.ID, 100, "creator-credit")
	var wg sync.WaitGroup
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if status, data := buyer.do("POST", buy, buyer.Token, key1); status != 200 && status != 201 {
				t.Errorf("%d %v", status, data)
			}
		}()
	}
	wg.Wait()
	buyer.req("POST", buy, key2, 409)
	buyer.req("POST", download, key1, 422)
	if balance(t, buyer) != 70 || balance(t, author) != 30 {
		t.Fatal("incorrect balances")
	}
	note := p("/creator-products/%d/notes", sub)
	buyer.req("POST", note, map[string]string{"body": "bad"}, 404)
	author.req("POST", p("/creator-products/%d/notes", digital), map[string]string{"body": "bad"}, 404)
	author.req("POST", note, map[string]string{"body": "Второй день"}, 204)
	got := items(buyer.req("GET", library, nil, 200))[0].(map[string]any)
	exp, err := time.Parse(time.RFC3339Nano, got["expires_at"].(string))
	if err != nil || time.Until(exp) < 29*24*time.Hour || got["body"] != "Второй день\n\nПервый день" {
		t.Fatalf("access: %v", got)
	}
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE creator_purchases SET expires_at=now()-interval '1 minute' WHERE product_id=$1`, sub); err != nil {
		t.Fatal(err)
	}
	buyer.req("POST", buy, key1, 200)
	if items(buyer.req("GET", library, nil, 200))[0].(map[string]any)["body"] != nil {
		t.Fatal("expired subscription reactivated by replay")
	}
	buyer.req("POST", buy, key2, 201)
	key3 := map[string]any{"price": 30, "idempotency_key": "c6f8067c-0313-4837-b79a-53ae2b08e9a3"}
	buyer.req("POST", download, key3, 201)
	archive := p("/creator-products/%d", digital)
	buyer.req("DELETE", archive, nil, 404)
	author.req("DELETE", archive, nil, 204)
	if len(items(buyer.req("GET", catalog, nil, 200))) != 1 || items(buyer.req("GET", library, nil, 200))[0].(map[string]any)["body"] != "Палатка" {
		t.Fatal("archiving revoked access or kept selling")
	}
	verifyEmail(t, srv, guest)
	guest.req("POST", download, key3, 409)
	author.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "only_me"}, 200)
	if len(items(guest.req("GET", profile, nil, 200))) != 0 || len(items(guest.req("GET", catalog, nil, 200))) != 0 {
		t.Fatal("products of closed profile visible")
	}
	guest.req("POST", buy, key3, 404)
	if len(items(buyer.req("GET", library, nil, 200))) != 2 {
		t.Fatal("closing author profile revoked paid access")
	}
	author.req("PATCH", p("/users/me/privacy"), map[string]any{"profile_visibility": "everyone"}, 200)
	guest.req("POST", p("/users/%d/block", author.ID), nil, 204)
	if len(items(guest.req("GET", profile, nil, 200))) != 0 {
		t.Fatal("blocked author visible")
	}
	guest.req("POST", buy, key3, 404)
	if balance(t, buyer) != 10 || balance(t, author) != 90 {
		t.Fatal("incorrect settlement")
	}
	checkInvariant(t, srv)
}
