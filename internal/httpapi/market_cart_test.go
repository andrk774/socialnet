package httpapi

import (
	"encoding/json"
	"testing"
)

func TestMarketExpectedItemsMatchLockedCart(t *testing.T) {
	locked := []checkoutLine{{id: 8, seller: 90, title: "Книга", price: 10, qty: 2}}
	item := expectedCheckoutItem{ID: 8, Seller: 90, Title: "Книга", Price: 10, Quantity: 2}
	if !sameMarketCart(nil, locked) || !sameMarketCart([]expectedCheckoutItem{item}, locked) {
		t.Fatal("legacy checkout or unchanged cart rejected")
	}
	if sameMarketCart([]expectedCheckoutItem{}, locked) || sameMarketCart([]expectedCheckoutItem{item, item}, locked) {
		t.Fatal("cart size changed")
	}
	for _, change := range []func(*expectedCheckoutItem){
		func(i *expectedCheckoutItem) { i.ID++ },
		func(i *expectedCheckoutItem) { i.Seller++ },
		func(i *expectedCheckoutItem) { i.Title = "Журнал" },
		func(i *expectedCheckoutItem) { i.Price, i.Quantity = 20, 1 },
	} {
		other := item
		change(&other)
		if sameMarketCart([]expectedCheckoutItem{other}, locked) {
			t.Errorf("same-total substitution accepted: %+v", other)
		}
	}
}

func TestMarketExpectedItemsFollowCartAndLockOrder(t *testing.T) {
	const payload = `[{"id":2,"seller_id":11,"title":"Дневник","price":120,"quantity":3},{"id":10,"seller_id":5,"title":"Ручка","price":25,"quantity":2}]`
	var items []expectedCheckoutItem
	if err := json.Unmarshal([]byte(payload), &items); err != nil {
		t.Fatal(err)
	}
	locked := []checkoutLine{
		{id: 2, seller: 11, title: "Дневник", price: 120, qty: 3},
		{id: 10, seller: 5, title: "Ручка", price: 25, qty: 2},
	}
	if !sameMarketCart(items, locked) {
		t.Fatal("numeric product order must match the locked cart")
	}
	items[0], items[1] = items[1], items[0]
	if sameMarketCart(items, locked) {
		t.Fatal("reordered confirmation should be rejected")
	}
}
