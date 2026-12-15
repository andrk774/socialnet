package httpapi

import (
	"sync"
	"testing"
	"time"
)

func TestAdvertisingSandbox(t *testing.T) {
	s, admin, owner, viewer, reg := setupWallet(t)
	other := reg("adviewer")
	owner.req("PUT", p("/admin/ads/settings"), map[string]any{"enabled": true, "cpm_kopecks": 1000}, 403)
	owner.req("GET", p("/mod/ads/campaigns"), nil, 403)
	viewer.req("POST", p("/ads/serve"), nil, 204)
	admin.req("PUT", p("/admin/ads/settings"), map[string]any{"enabled": true, "cpm_kopecks": 0}, 422)
	admin.req("PUT", p("/admin/ads/settings"), map[string]any{"enabled": true, "cpm_kopecks": 1000}, 200)
	body := map[string]any{"title": "Test campaign", "body": "Plain <script> text", "target_url": "https://example.com/offer", "advertiser": "Test advertiser", "budget_kopecks": 100, "starts_at": time.Now().Add(-time.Minute), "ends_at": time.Now().Add(time.Hour), "owner_id": admin.ID, "status": "active"}
	body["target_url"] = "javascript:alert(1)"
	owner.req("POST", p("/ads/campaigns"), body, 422)
	body["target_url"] = "https://example.com/offer"
	c := owner.req("POST", p("/ads/campaigns"), body, 201)
	id := int64(c["id"].(float64))
	if len(items(viewer.req("GET", p("/ads/campaigns"), nil, 200))) != 0 {
		t.Fatal("foreign campaign disclosed")
	}
	viewer.req("POST", p("/ads/campaigns/%d/action", id), map[string]any{"action": "submit"}, 409)
	viewer.req("POST", p("/ads/serve"), nil, 204)
	owner.req("POST", p("/ads/campaigns/%d/action", id), map[string]any{"action": "submit"}, 204)
	viewer.req("POST", p("/ads/serve"), nil, 204)
	admin.req("POST", p("/mod/ads/campaigns/%d/action", id), map[string]any{"action": "approve"}, 204)
	owner.req("PUT", p("/ads/campaigns/%d", id), body, 409)
	owner.req("POST", p("/ads/serve"), nil, 204)
	if _, err := s.store.Pool().Exec(t.Context(), "INSERT INTO subscriptions(user_id,expires_at,auto_renew) VALUES ($1,now()+interval '1 hour',false)", viewer.ID); err != nil {
		t.Fatal(err)
	}
	viewer.req("POST", p("/ads/serve"), nil, 204)
	if _, err := s.store.Pool().Exec(t.Context(), "UPDATE subscriptions SET expires_at=now()-interval '1 minute' WHERE user_id=$1", viewer.ID); err != nil {
		t.Fatal(err)
	}
	delivery := viewer.req("POST", p("/ads/serve"), nil, 200)
	token := delivery["token"].(string)
	event := map[string]any{"token": token, "kind": "impression"}
	other.req("POST", p("/ads/events"), event, 404)
	viewer.req("POST", p("/ads/events"), event, 409) // minimum visibility time
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE ad_deliveries SET created_at=now()-interval '2 seconds'`); err != nil {
		t.Fatal(err)
	}
	viewer.req("POST", p("/ads/events"), map[string]any{"token": token, "kind": "click"}, 409)
	viewer.req("POST", p("/ads/events"), event, 204)
	viewer.req("POST", p("/ads/events"), event, 204)
	viewer.req("POST", p("/ads/events"), map[string]any{"token": token, "kind": "click"}, 204)
	viewer.req("POST", p("/ads/events"), map[string]any{"token": token, "kind": "click"}, 204)
	stats := items(owner.req("GET", p("/ads/campaigns"), nil, 200))[0].(map[string]any)
	if stats["impressions"] != float64(1) || stats["clicks"] != float64(1) || stats["spent_milli_kopecks"] != float64(1000) || stats["owner_id"] != float64(owner.ID) {
		t.Fatal("incorrect counters or owner", stats)
	}
	viewer.req("POST", p("/ads/serve"), nil, 204)
	owner.req("POST", p("/ads/campaigns/%d/action", id), map[string]any{"action": "pause"}, 204)
	other.req("POST", p("/ads/serve"), nil, 204)
	owner.req("POST", p("/ads/campaigns/%d/action", id), map[string]any{"action": "resume"}, 204)
	d := other.req("POST", p("/ads/serve"), nil, 200)
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE ad_deliveries SET created_at=now()-interval '31 minutes' WHERE token=$1`, d["token"]); err != nil {
		t.Fatal(err)
	}
	other.req("POST", p("/ads/events"), map[string]any{"token": d["token"], "kind": "impression"}, 409)
	admin.req("POST", p("/mod/ads/campaigns/%d/action", id), map[string]any{"action": "reject", "note": "Test stop"}, 204)
	owner.req("POST", p("/ads/campaigns/%d/action", id), map[string]any{"action": "resume"}, 409)
	if balance(t, owner) != 0 || balance(t, viewer) != 0 {
		t.Fatal("test advertising touched wallet")
	}

	// Two valid offers compete for the last available impression budget.
	body["budget_kopecks"] = 1
	c = owner.req("POST", p("/ads/campaigns"), body, 201)
	id = int64(c["id"].(float64))
	owner.req("POST", p("/ads/campaigns/%d/action", id), map[string]any{"action": "submit"}, 204)
	admin.req("POST", p("/mod/ads/campaigns/%d/action", id), map[string]any{"action": "approve"}, 204)
	a, b := reg("budgeta"), reg("budgetb")
	da := a.req("POST", p("/ads/serve"), nil, 200)
	db := b.req("POST", p("/ads/serve"), nil, 200)
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE ad_deliveries SET created_at=now()-interval '2 seconds' WHERE campaign_id=$1`, id); err != nil {
		t.Fatal(err)
	}
	codes := make(chan int, 2)
	var wg sync.WaitGroup
	for _, v := range []struct {
		u     *tuser
		token any
	}{{a, da["token"]}, {b, db["token"]}} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			code, _ := v.u.do("POST", p("/ads/events"), v.u.Token, map[string]any{"token": v.token, "kind": "impression"})
			codes <- code
		}()
	}
	wg.Wait()
	close(codes)
	counts := map[int]int{}
	for code := range codes {
		counts[code]++
	}
	if counts[204] != 1 || counts[409] != 1 {
		t.Fatal("budget race", counts)
	}
	var impressions, spent int64
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT impressions,spent_milli_kopecks FROM ad_campaigns WHERE id=$1`, id).Scan(&impressions, &spent); err != nil || impressions != 1 || spent != 1000 {
		t.Fatal("budget exceeded", err, impressions, spent)
	}
	if balance(t, owner) != 0 {
		t.Fatal("real wallet charged")
	}
	// An anonymized account remains in users, so FK cascades alone are insufficient.
	if _, err := s.store.DeleteAccount(t.Context(), owner.ID); err != nil {
		t.Fatal(err)
	}
	var remaining int
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM ad_campaigns WHERE owner_id=$1`, owner.ID).Scan(&remaining); err != nil || remaining != 0 {
		t.Fatal("advertiser data retained", err, remaining)
	}
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM ad_deliveries`).Scan(&remaining); err != nil || remaining != 0 {
		t.Fatal("deleted campaign deliveries retained", err, remaining)
	}
}
