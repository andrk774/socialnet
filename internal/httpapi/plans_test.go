package httpapi

import "testing"

func TestAlbumPlans(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alpha39"), register(t, ts, "beta39"), register(t, ts, "other39")
	id := idOf(a.req("POST", p("/photo-albums"), map[string]any{"title": "Week"}, 201))
	path := p("/shared-albums/%d", id)
	plan := path + "/plans"
	member := p("/shared-albums/%d/members/%d", id, b.ID)
	add := map[string]any{"action": "add", "title": "Tea"}
	b.req("POST", plan, add, 404)
	a.req("PUT", member, nil, 204)
	item := idOf(a.req("POST", plan, add, 200))
	meeting := idOf(b.req("POST", plan, map[string]any{"action": "add", "title": "Lunch", "event_at": "2027-03-01T11:00:00Z"}, 200))
	c.req("GET", path, nil, 404)
	b.req("POST", plan, map[string]any{"action": "add", "title": "   "}, 422)
	check := map[string]any{"id": item, "action": "check", "revision": 1, "done": true}
	b.req("POST", plan, check, 200)
	a.req("POST", plan, check, 409)
	a.req("POST", plan, map[string]any{"id": meeting, "action": "check", "revision": 1, "done": true}, 422)
	b.req("POST", plan, map[string]any{"id": item, "action": "remove", "revision": 2}, 403)
	a.req("POST", plan, map[string]any{"id": meeting, "action": "edit", "revision": 1, "title": "New", "event_at": "2027-03-02T10:00:00Z"}, 200)
	a.req("DELETE", member, nil, 204)
	b.req("POST", plan, check, 404)
	b.req("GET", path, nil, 404)
	a.req("POST", plan, map[string]any{"id": item, "action": "remove", "revision": 2}, 200)
	a.req("POST", plan, map[string]any{"id": meeting, "action": "remove", "revision": 2}, 200)
}

func TestVerifiedServiceReview(t *testing.T) {
	_, admin, buyer, seller, reg := setupWallet(t)
	other := reg("outsider39")
	id := idOf(seller.req("POST", p("/market/products"), map[string]any{"title": "Lesson", "category": "Work", "stock": 2, "price": 320, "active": true, "is_service": true}, 201))
	path := p("/market/products/%d/feedback", id)
	review := map[string]any{"body": "Excellent", "rating": 5}
	seller.req("PUT", path, review, 403)
	buyer.req("PUT", path, review, 403)
	buyer.req("PUT", p("/market/cart"), map[string]any{"product_id": id, "quantity": 1}, 204)
	mint(t, admin, buyer.ID, 700, "seed-coins")
	buyer.req("POST", p("/market/orders"), map[string]any{"request_key": "checkout-0039", "expected_total": 320}, 201)
	order := items(buyer.req("GET", p("/market/orders"), nil, 200))[0].(map[string]any)
	if order["is_service"] != true {
		t.Fatal("service type lost")
	}
	oid := int64(order["id"].(float64))
	seller.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "accepted"}, 204)
	seller.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "shipped", "tracking": "Online"}, 204)
	buyer.req("PUT", path, review, 403)
	buyer.req("POST", p("/market/orders/%d/status", oid), map[string]any{"status": "completed"}, 204)
	buyer.req("PUT", path, map[string]any{"body": "Invalid", "rating": 6}, 422)
	buyer.req("PUT", path, review, 204)
	review["rating"] = 4
	buyer.req("PUT", path, review, 204)
	other.req("DELETE", path, nil, 204)
	data := items(other.req("GET", path, nil, 200))
	if len(data) != 1 {
		t.Fatal("one review per buyer")
	}
	row := data[0].(map[string]any)
	if row["mine"] != false || row["rating"] != float64(4) || len(row) != 4 {
		t.Fatal("review projection")
	}
	buyer.req("DELETE", path, nil, 204)
	if len(items(seller.req("GET", path, nil, 200))) != 0 {
		t.Fatal("removed review")
	}
}
