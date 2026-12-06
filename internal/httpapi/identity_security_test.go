package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"github.com/coreos/go-oidc/v3/oidc"
	jose "github.com/go-jose/go-jose/v4"
	"github.com/golang-jwt/jwt/v5"
	"net/http"
	"net/http/httptest"
	"socialnet/internal/config"
	"testing"
	"time"
)

func TestIdentityLogoutSignedTokens(t *testing.T) {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	jwks := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &key.PublicKey, KeyID: "test", Algorithm: "RS256", Use: "sig"}}})
	}))
	defer jwks.Close()
	verifier := oidc.NewVerifier("https://id.example/realm", oidc.NewRemoteKeySet(context.Background(), jwks.URL), &oidc.Config{ClientID: "socialnet", SkipExpiryCheck: true})
	now := time.Now()
	for _, name := range []string{"valid", "wrong issuer", "wrong audience", "wrong signature", "nonce", "missing event", "bad event", "missing jti", "missing sid sub", "old", "future", "expired"} {
		t.Run(name, func(t *testing.T) {
			claims := jwt.MapClaims{"iss": "https://id.example/realm", "aud": "socialnet", "iat": now.Unix(), "jti": "unique", "sid": "session", "events": map[string]any{"http://schemas.openid.net/event/backchannel-logout": map[string]any{}}}
			sign := key
			switch name {
			case "wrong issuer":
				claims["iss"] = "https://other.example"
			case "wrong audience":
				claims["aud"] = "other"
			case "wrong signature":
				sign = other
			case "nonce":
				claims["nonce"] = nil
			case "missing event":
				delete(claims, "events")
			case "bad event":
				claims["events"] = map[string]any{"http://schemas.openid.net/event/backchannel-logout": true}
			case "missing jti":
				delete(claims, "jti")
			case "missing sid sub":
				delete(claims, "sid")
			case "old":
				claims["iat"] = now.Unix() - 301
			case "future":
				claims["iat"] = now.Unix() + 31
			case "expired":
				claims["exp"] = now.Unix() - 1
			}
			token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
			token.Header["kid"] = "test"
			raw, e := token.SignedString(sign)
			if e != nil {
				t.Fatal(e)
			}
			_, e = verifyLogoutToken(context.Background(), verifier, raw, now)
			if (e == nil) != (name == "valid") {
				t.Fatalf("unexpected verification: %v", e)
			}
		})
	}
}
func TestIdentityHostCookie(t *testing.T) {
	s := &Server{cfg: config.Config{CookieSecure: true}}
	w := httptest.NewRecorder()
	s.setRefreshCookie(w, "secret", time.Hour)
	var found bool
	for _, c := range w.Result().Cookies() {
		if c.Name == "__Host-social_session" {
			found = true
			if c.Path != "/" || c.Domain != "" || !c.Secure || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode {
				t.Fatalf("unsafe cookie: %+v", c)
			}
		} else if c.Name == refreshCookie && c.MaxAge != -1 {
			t.Fatal("legacy cookie not expired")
		}
	}
	if !found {
		t.Fatal("host cookie absent")
	}
}
func TestIdentityWSTicketSessionBinding(t *testing.T) {
	tickets := newWSTickets()
	token := tickets.issue(42, "session-a")
	v, ok := tickets.consumeSession(token)
	if !ok || v.userID != 42 || v.sid != "session-a" {
		t.Fatal("binding lost")
	}
	if _, ok = tickets.consumeSession(token); ok {
		t.Fatal("replayed ticket")
	}
}
