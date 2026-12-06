package httpapi

import "testing"

func TestMonetizationPlanAndAccess(t *testing.T) {
	srv, admin, anna, _, _ := setupWallet(t)
	anna.req("GET", p("/admin/monetization"), nil, 403)
	result := admin.req("GET", p("/admin/monetization"), nil, 200)
	metrics := result["metrics"].(map[string]any)
	if metrics["net"] != float64(0) {
		t.Fatal(metrics)
	}
	mint(t, admin, anna.ID, 100, "analytics-mint")
	result = admin.req("GET", p("/admin/monetization"), nil, 200)
	if result["metrics"].(map[string]any)["net"] != float64(0) {
		t.Fatal("mint counted as revenue")
	}
	plan := result["plan"].(map[string]any)
	plan["costs"] = 1000
	anna.req("PUT", p("/admin/monetization/plan"), plan, 403)
	admin.req("PUT", p("/admin/monetization/plan"), plan, 200)
	admin.req("PUT", p("/admin/monetization/plan"), plan, 409)
	plan["whale_rub"] = -1
	admin.req("PUT", p("/admin/monetization/plan"), plan, 422)
	admin.req("GET", p("/admin/monetization?days=1"), nil, 422)
	anna.req("POST", p("/product-events"), map[string]string{"event": "unknown"}, 422)
	for range 2 {
		anna.req("POST", p("/product-events"), map[string]string{"event": "session"}, 204)
	}
	var count int
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM product_events WHERE user_id=$1`, anna.ID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("dedup: %d %v", count, err)
	}
	result = admin.req("GET", p("/admin/monetization"), nil, 200)
	if result["plan"].(map[string]any)["costs"] != float64(1000) {
		t.Fatal("plan not persisted")
	}
}
