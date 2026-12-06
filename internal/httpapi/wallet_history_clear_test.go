package httpapi

import "testing"

func TestWalletHistoryClear(t *testing.T) {
	srv, admin, anna, bob, _ := setupWallet(t)
	mint(t, admin, anna.ID, 100, "clear-a")
	mint(t, admin, bob.ID, 200, "clear-b")
	before := balance(t, anna)
	anna.req("POST", p("/wallet/history/clear"), nil, 204)
	w := anna.req("GET", p("/wallet"), nil, 200)
	if w["balance"].(float64) != before || len(items(w["transactions"].(map[string]any))) != 0 {
		t.Fatal("balance/history", w)
	}
	if len(items(bob.req("GET", p("/wallet"), nil, 200)["transactions"].(map[string]any))) == 0 {
		t.Fatal("other wallet hidden")
	}
	mint(t, admin, anna.ID, 10, "clear-new")
	if len(items(anna.req("GET", p("/wallet"), nil, 200)["transactions"].(map[string]any))) != 1 {
		t.Fatal("new transaction hidden")
	}
	checkInvariant(t, srv)
}
