package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"socialnet/internal/yookassa"
	"strings"
	"testing"
)

func TestYooKassaSettings(t *testing.T) {
	srv, admin, anna, _, reg := setupWallet(t)
	srv.cfg.AppURL = "https://social.mangoecosystem.ru"
	const fixtureKey = "local-only-fixture"
	const shop = "123456"
	path := p("/admin/yookassa")
	get := func() map[string]any { return admin.req("GET", path, nil, 200) }
	if a := get(); a["key_set"] != false || a["operator_ready"] != false || a["enabled"] != false || a["webhook_url"] != "https://social.mangoecosystem.ru/api/v1/payments/yookassa" {
		t.Fatal(a)
	}
	anna.req("GET", path, nil, 403)
	fake := &fakeYooKassa{payments: map[string]*yookassa.Payment{}, byKey: map[string]string{}}
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, key, ok := r.BasicAuth()
		if !ok || key != fixtureKey {
			http.Error(w, fixtureKey, 401)
			return
		}
		if r.URL.Path == "/me" && r.Method == "GET" {
			_, _ = fmt.Fprintf(w, `{"account_id":%q,"status":"enabled","test":%t,"fiscalization":{"enabled":%t,"provider":"yoo_receipt"}}`, id, id == "2", id != "3")
			return
		}
		r.SetBasicAuth("shop", "secret")
		if r.Method == "POST" {
			rec := httptest.NewRecorder()
			fake.ServeHTTP(rec, r)
			var pay yookassa.Payment
			_ = json.Unmarshal(rec.Body.Bytes(), &pay)
			pay.Test = false
			_ = json.NewEncoder(w).Encode(pay)
			return
		}
		fake.ServeHTTP(w, r)
	}))
	defer provider.Close()
	srv.cfg.YooKassaAPIURL = provider.URL
	input := map[string]any{"shop_id": shop, "secret_key": "wrong", "vat_code": 11, "tax_system_code": 2, "webhook_confirmed": true, "enabled": false, "version": 0}
	anna.req("PUT", path, input, 403)
	admin.req("PUT", path, input, 422)
	input["secret_key"] = fixtureKey
	in := admin.req("PUT", path, input, 200)
	if in["key_set"] != true || in["enabled"] != false || in["receipts_enabled"] != true || strings.Contains(fmt.Sprint(in), fixtureKey) {
		t.Fatal("settings or key exposure")
	}
	admin.req("PUT", path, input, 409)
	input["version"] = 1
	input["enabled"] = true
	admin.req("PUT", path, input, 422)
	input["secret_key"] = ""
	input["shop_id"] = "2"
	admin.req("PUT", path, input, 422)
	var encrypted []byte
	var leaked bool
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT key_enc,EXISTS(SELECT FROM audit_log WHERE target LIKE '%/yookassa%' AND details IS NOT NULL) FROM checkout_settings`).Scan(&encrypted, &leaked); err != nil || leaked || len(encrypted) == 0 || bytes.Contains(encrypted, []byte(fixtureKey)) {
		t.Fatal("audit or stored key", err)
	}
	op := map[string]any{"name": "ООО «Локальный стенд»", "address": "Улица примера, дом 1", "inn": "0000000000", "email": "ops@example.test", "revision": 3, "publish": true}
	admin.req("PUT", path+"/operator", op, 422)
	op["inn"] = "1234567894"
	op["publish"] = false
	admin.req("PUT", path+"/operator", op, 422)
	op["publish"] = true
	admin.req("PUT", path+"/operator", op, 204)
	admin.req("PUT", path, input, 428)
	if a := anna.req("GET", p("/users/me/consents"), nil, 200); a["revision"] != float64(4) || a["required"] != true {
		t.Fatal(a)
	}
	consent := map[string]any{"accept_terms": true, "pd_consent": true, "age_confirmed": true, "legal_revision": 3}
	admin.req("POST", p("/users/me/consents"), consent, 409)
	consent["legal_revision"] = 4
	for _, u := range []*tuser{admin, anna} {
		u.req("POST", p("/users/me/consents"), consent, 204)
	}
	op["revision"] = 4
	admin.req("PUT", path+"/operator", op, 409)
	if a := reg("newuser").req("GET", p("/users/me"), nil, 200); a["consent_required"] != false {
		t.Fatal("new registration needs consent")
	}
	resp, err := http.Get(anna.base + "/legal/privacy")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.Contains(string(body), "Локальный стенд") || strings.Contains(string(body), "Тестовые реквизиты") {
		t.Fatal("operator not published")
	}
	input["secret_key"] = fixtureKey
	for _, id := range []string{"2", "3"} {
		input["shop_id"] = id
		admin.req("PUT", path, input, 422)
	}
	input["shop_id"] = shop
	input["secret_key"] = ""
	input["webhook_confirmed"] = false
	admin.req("PUT", path, input, 422)
	input["webhook_confirmed"] = true
	admin.req("PUT", path, input, 200)
	if anna.req("GET", p("/wallet/packages"), nil, 200)["enabled"] != true {
		t.Fatal("shop not live")
	}
	pay := anna.req("POST", p("/wallet/purchases"), map[string]string{"package_id": "coins_100"}, 201)
	remoteID := fake.byKey[pay["id"].(string)]
	receipt := fake.requests[0].Receipt
	if receipt.Customer.Email != "anna@example.com" || receipt.TaxSystemCode != 2 || receipt.Items[0].VATCode != 11 {
		t.Fatal("receipt")
	}
	fake.mu.Lock()
	fake.down = true
	fake.mu.Unlock()
	admin.req("POST", path+"/pause", nil, 200)
	fake.mu.Lock()
	fake.down = false
	fake.mu.Unlock()
	if _, err := srv.store.CreatePayment(t.Context(), anna.ID, "coins_100", 100, 9900, "anna@example.com", 2); err == nil {
		t.Fatal("stale checkout after pause")
	}
	anna.req("POST", p("/wallet/purchases"), map[string]string{"package_id": "coins_100"}, 503)
	fake.set(remoteID, "succeeded")
	endpoint := "/api/v1/payments/yookassa"
	notify := func(ip string) int {
		req := httptest.NewRequest("POST", endpoint, strings.NewReader(fmt.Sprintf(`{"type":"notification","event":"payment.succeeded","object":{"id":%q}}`, remoteID)))
		req.RemoteAddr = ip + ":443"
		w := httptest.NewRecorder()
		srv.handleYooKassaWebhook(w, req)
		return w.Code
	}
	if notify("127.0.0.1") != 403 || notify("185.71.76.1") != 502 || balance(t, anna) != 0 {
		t.Fatal("unverified event credited")
	}
	fake.set(remoteID, "succeeded", func(p *yookassa.Payment) { p.Test = false; p.ReceiptRegistration = "succeeded" })
	if notify("185.71.76.1") != 200 || notify("185.71.76.1") != 200 || balance(t, anna) != 100 {
		t.Fatal("duplicate or missing payment")
	}
	if a := get(); a["last_event"] != "payment.succeeded" || a["last_receipt"] != "succeeded" || a["enabled"] != false {
		t.Fatal(a)
	}
	input["version"] = 3
	input["shop_id"] = "5"
	input["enabled"] = false
	input["secret_key"] = fixtureKey
	admin.req("PUT", path, input, 409)
	checkInvariant(t, srv)
}
