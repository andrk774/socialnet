package httpapi

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestMobileParameters(t *testing.T) {
	valid := url.Values{"mobile_challenge": {strings.Repeat("a", 43)}, "mobile_state": {strings.Repeat("b", 43)}}
	if _, err := mobileParameters(valid); err != nil {
		t.Fatal(err)
	}
	for _, q := range []url.Values{{"mobile_challenge": {""}}, {"mobile_state": {strings.Repeat("b", 43)}}, {"mobile_challenge": {strings.Repeat("a", 43), strings.Repeat("a", 43)}, "mobile_state": {strings.Repeat("b", 43)}}} {
		if _, err := mobileParameters(q); err == nil {
			t.Fatal("malformed mobile request accepted")
		}
	}
}
func TestMobileLoginProofReplayRevocation(t *testing.T) {
	_, s, _ := setupFull(t, 100)
	ctx := context.Background()
	user, err := s.store.OIDCUser(ctx, "mango", "https://id.example", "mobile-test")
	if err != nil {
		t.Fatal(err)
	}
	verifier := strings.Repeat("v", 43)
	mobile := mobileLogin{base64.RawURLEncoding.EncodeToString(oidcHash(verifier)), strings.Repeat("s", 43)}
	issue := func() string {
		req := httptest.NewRequest("GET", "https://app.test/callback", nil)
		req = req.WithContext(context.WithValue(req.Context(), mobileLoginKey{}, mobile))
		req = req.WithContext(context.WithValue(req.Context(), identityContextKey{}, identitySession{"mango", "https://id.example", "mobile-test", "mobile-sid"}))
		w := httptest.NewRecorder()
		s.startSession(w, req, user, http.StatusSeeOther)
		if w.Code != 303 || len(w.Result().Cookies()) != 0 {
			t.Fatalf("session leaked to browser/status: %d", w.Code)
		}
		target, e := url.Parse(w.Header().Get("Location"))
		if e != nil {
			t.Fatal(e)
		}
		if target.Scheme != "com.socialnet.mobile" || target.Host != "login" || target.Query().Get("state") != mobile.State || len(target.Query()) != 2 {
			t.Fatal("invalid callback")
		}
		return target.Query().Get("code")
	}
	exchange := func(code, proof string) *httptest.ResponseRecorder {
		body, _ := json.Marshal(map[string]string{"code": code, "verifier": proof})
		req := httptest.NewRequest("POST", "/api/v1/auth/mobile/exchange", strings.NewReader(string(body)))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		s.handleMobileExchange(w, req)
		return w
	}
	code := issue()
	if w := exchange(code, strings.Repeat("x", 43)); w.Code != 401 {
		t.Fatal("wrong proof accepted")
	}
	if w := exchange(code, verifier); w.Code != 200 || !strings.Contains(w.Body.String(), "access_token") || len(w.Result().Cookies()) == 0 {
		t.Fatalf("valid exchange failed: %d", w.Code)
	}
	if w := exchange(code, verifier); w.Code != 401 {
		t.Fatal("replay accepted")
	}
	code = issue()
	if err := s.store.ApplyOIDCLogout(ctx, "https://id.example", "mobile-logout", "mobile-sid", ""); err != nil {
		t.Fatal(err)
	}
	if w := exchange(code, verifier); w.Code != 401 {
		t.Fatalf("revoked session accepted: %d", w.Code)
	}
	code = issue()
	if _, err := s.store.Pool().Exec(ctx, `UPDATE mobile_login_codes SET expires_at=now()-interval '1 second'`); err != nil {
		t.Fatal(err)
	}
	if w := exchange(code, verifier); w.Code != 401 {
		t.Fatal("expired code accepted")
	}
}
