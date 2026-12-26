package httpapi

import (
	"net/http/httptest"
	"socialnet/internal/yookassa"
	"testing"
)

func TestComparePendingNoSettlement(t *testing.T) {
	srv, admin, buyer, _, _ := setupWallet(t)
	f := &fakeYooKassa{payments: map[string]*yookassa.Payment{}, byKey: map[string]string{}}
	mock := httptest.NewServer(f)
	defer mock.Close()
	srv.yookassa = yookassa.New(mock.URL, "shop", "secret")
	srv.cfg.YooKassaVATCode = 11
	wallet := func() float64 { return buyer.req("GET", p("/wallet"), nil, 200)["balance"].(float64) }
	before := wallet()
	purchase := buyer.req("POST", p("/wallet/purchases"), map[string]any{"package_id": "coins_100"}, 201)
	id := purchase["id"].(string)
	url := p("/admin/finance/compare")
	body := map[string]any{"ids": []string{id}}
	buyer.req("POST", url, body, 403)
	admin.req("POST", url, map[string]any{"ids": []string{id, id}}, 422)
	admin.req("POST", url, map[string]any{"ids": []string{}}, 422)
	check := func(want string) {
		t.Helper()
		out := admin.req("POST", url, body, 200)
		if out[want] != float64(1) || len(out) != 6 {
			t.Fatalf("expected %s, got %v", want, out)
		}
	}
	check("pending")
	f.mu.Lock()
	payment := f.payments[f.byKey[id]]
	payment.Paid = true
	payment.Status = "succeeded"
	f.mu.Unlock()
	check("paid")
	f.mu.Lock()
	owner := payment.Metadata["user_id"]
	payment.Metadata["user_id"] = "0"
	f.mu.Unlock()
	check("mismatch")
	f.mu.Lock()
	payment.Metadata["user_id"] = owner
	payment.Amount.Value = "0.01"
	f.mu.Unlock()
	check("mismatch")
	f.mu.Lock()
	f.down = true
	f.mu.Unlock()
	check("unknown")
	if before != wallet() {
		t.Fatal("comparison changed balance")
	}
	checkInvariant(t, srv)
}
