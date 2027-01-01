package httpapi

import (
	"sync"
	"testing"
	"time"
)

func TestDiscoveryDating(t *testing.T) {
	_, _, a, b, reg := setupWallet(t)
	profile := map[string]any{"birth_date": "1998-01-01", "city": "Казань", "bio": "Люблю горы", "interests": "походы, книги", "visible": true}
	profile["birth_date"] = time.Now().AddDate(-17, 0, 0).Format("2006-01-02")
	a.req("PUT", p("/dating/me"), profile, 422)
	profile["birth_date"] = "1998-01-01"
	a.req("PUT", p("/dating/me"), profile, 204)
	b.req("PUT", p("/dating/me"), profile, 204)
	list := items(a.req("GET", p("/dating"), nil, 200))
	if len(list) != 1 {
		t.Fatal(list)
	}
	if _, ok := list[0].(map[string]any)["birth_date"]; ok {
		t.Fatal("private birthday exposed")
	}
	a.req("POST", p("/dating/%d/like", b.ID), map[string]any{"kind": "super"}, 204)
	b.req("POST", p("/dating/%d/like", a.ID), map[string]any{"kind": "like"}, 204)
	if len(items(a.req("GET", p("/dating?mode=matches"), nil, 200))) != 1 {
		t.Fatal("match missing")
	}
	b.req("POST", p("/users/%d/block", a.ID), nil, 204)
	if len(items(a.req("GET", p("/dating?mode=matches"), nil, 200))) != 0 {
		t.Fatal("blocked profile exposed")
	}
	a.req("POST", p("/dating/%d/like", b.ID), map[string]any{"kind": "like"}, 404)
	a.req("POST", p("/dating/boost"), nil, 204)
	a.req("POST", p("/dating/boost"), nil, 409)
	c := reg("hidden")
	c.req("GET", p("/dating"), nil, 200)
	c.req("POST", p("/dating/%d/like", a.ID), map[string]any{"kind": "like"}, 409)
}

func TestDiscoveryMarket(t *testing.T) {
	srv, admin, buyer, seller, reg := setupWallet(t)
	outsider := reg("outsider")
	product := map[string]any{"title": "Рюкзак", "description": "Для прогулок", "category": "Походы", "price": 500, "stock": 3, "active": true}
	id := idOf(seller.req("POST", p("/market/products"), product, 201))
	buyer.req("PUT", p("/market/products/%d", id), product, 404)
	seller.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 1}, 409)
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 2}, 204)
	// Только явный ноль удаляет строку. Ошибка формата не должна менять корзину.
	for _, quantity := range []any{nil, -1, 100, 99999} {
		buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": quantity}, 422)
	}
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id}, 422)
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 1.5}, 400)
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 1, "price": 100}, 400)
	cart := items(buyer.req("GET", p("/market/cart"), nil, 200))
	if len(cart) != 1 || cart[0].(map[string]any)["quantity"] != float64(2) {
		t.Fatal("invalid quantity changed cart")
	}
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 0}, 204)
	if len(items(buyer.req("GET", p("/market/cart"), nil, 200))) != 0 {
		t.Fatal("explicit removal failed")
	}
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 2}, 204)
	buyer.req("POST", p("/market/orders"), map[string]any{"request_key": "checkout-0001", "expected_total": 900}, 409)
	checkout := map[string]any{"request_key": "checkout-0001", "expected_total": 1000}
	expected := []map[string]any{{"id": id, "title": "Чужой товар", "price": 500, "seller_id": seller.ID, "quantity": 2}}
	checkout["expected_items"] = expected
	// The same total is insufficient if the confirmed product changed underneath the app.
	buyer.req("POST", p("/market/orders"), checkout, 409)
	expected[0]["title"] = "Рюкзак"
	buyer.req("POST", p("/market/orders"), checkout, 402)
	if len(items(buyer.req("GET", p("/market/cart"), nil, 200))) != 1 {
		t.Fatal("failed checkout cleared cart")
	}
	mint(t, admin, buyer.ID, 3000, "seed-coins")
	buyer.req("POST", p("/market/orders"), checkout, 201)
	buyer.req("POST", p("/market/orders"), checkout, 200)
	buyer.req("POST", p("/market/orders"), map[string]any{"request_key": "checkout-0001", "expected_total": 900}, 409)
	if balance(t, buyer) != 2000 || balance(t, seller) != 0 {
		t.Fatal("reservation failed")
	}
	orders := items(buyer.req("GET", p("/market/orders"), nil, 200))
	oid := int64(orders[0].(map[string]any)["id"].(float64))
	outsider.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "cancelled"}, 404)
	buyer.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "completed"}, 409)
	seller.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "accepted"}, 204)
	seller.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "shipped", "tracking": "Самовывоз"}, 204)
	buyer.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "cancelled"}, 409)
	buyer.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "completed"}, 204)
	buyer.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "completed"}, 204)
	if balance(t, seller) != 1000 {
		t.Fatal("settlement incorrect")
	}
	if buyer.req("GET", p("/loyalty"), nil, 200)["points"] != float64(10) {
		t.Fatal("cashback duplicated or missing")
	}
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 1}, 204)
	buyer.req("POST", p("/market/orders"), map[string]any{"request_key": "checkout-0002", "expected_total": 500}, 201)
	oid = int64(items(buyer.req("GET", p("/market/orders"), nil, 200))[0].(map[string]any)["id"].(float64))
	buyer.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "cancelled"}, 204)
	buyer.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "cancelled"}, 204)
	if balance(t, buyer) != 2000 {
		t.Fatal("refund incorrect")
	}
	checkInvariant(t, srv)
}

func TestDiscoveryConcurrentCheckout(t *testing.T) {
	srv, admin, a, b, _ := setupWallet(t)
	mint(t, admin, a.ID, 1000, "seed")
	id := idOf(b.req("POST", p("/market/products"), map[string]any{"title": "Last item", "category": "Test", "price": 100, "stock": 1, "active": true}, 201))
	a.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 1}, 204)
	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() {
			code, _ := a.do("POST", p("/market/orders"), a.Token, map[string]any{"request_key": "same-checkout", "expected_total": 100})
			if code != 200 && code != 201 {
				t.Errorf("checkout status %d", code)
			}
		})
	}
	wg.Wait()
	if balance(t, a) != 900 || len(items(a.req("GET", p("/market/orders"), nil, 200))) != 1 {
		t.Fatal("double checkout")
	}
	checkInvariant(t, srv)
}

func TestDiscoverySpokenAndGames(t *testing.T) {
	_, _, a, b, _ := setupWallet(t)
	series := map[string]any{"title": "Истории", "description": "Подкаст", "category": "Технологии", "kind": "podcast", "published": false}
	id := idOf(a.req("POST", p("/spoken"), series, 201))
	b.req("GET", p("/spoken/%d", id), nil, 404)
	b.req("PUT", p("/spoken/%d", id), series, 404)
	series["published"] = true
	a.req("PUT", p("/spoken/%d", id), series, 204)
	b.req("POST", p("/spoken/%d/subscribe", id), map[string]any{"enabled": true}, 204)
	if len(items(b.req("GET", p("/spoken?subscribed=true"), nil, 200))) != 1 {
		t.Fatal("subscription missing")
	}
	a.req("POST", p("/spoken/%d/episodes", id), map[string]any{"title": "Episode", "track_id": "00000000-0000-0000-0000-000000000000", "position": 1}, 409)
	game := idOf(a.req("POST", p("/apps"), map[string]any{"name": "Game", "redirect_uris": []string{"https://example.com/cb"}}, 201))
	draft := a.req("GET", p("/app-directory/%d", game), nil, 200)
	draft["kind"] = "game"
	draft["category"] = "Аркады"
	draft["published"] = true
	draft["launch_url"] = "https://example.com/game"
	a.req("PUT", p("/app-directory/%d", game), draft, 200)
	b.req("POST", p("/games/%d/scores", game), map[string]any{"user_id": b.ID, "score": 100}, 403)
	a.req("POST", p("/games/%d/achievements", game), map[string]any{"title": "Первые 100", "threshold": 100}, 201)
	a.req("POST", p("/games/%d/scores", game), map[string]any{"user_id": b.ID, "score": 100}, 204)
	a.req("POST", p("/games/%d/scores", game), map[string]any{"user_id": b.ID, "score": 1}, 204)
	ranking := b.req("GET", p("/games/%d/ranking", game), nil, 200)
	if ranking["scores"].([]any)[0].(map[string]any)["score"] != float64(100) || ranking["achievements"].([]any)[0].(map[string]any)["unlocked"] != true {
		t.Fatal(ranking)
	}
}
