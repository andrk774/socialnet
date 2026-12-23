package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"golang.org/x/oauth2"
)

type identityHTTPS struct{ http.RoundTripper }

func (t identityHTTPS) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.URL.Scheme != "https" || r.URL.User != nil {
		return nil, fmt.Errorf("OIDC requires HTTPS without credentials")
	}
	return t.RoundTripper.RoundTrip(r)
}

func (s *Server) identityPolicy(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.cfg.Identity.LocalAllowed() {
			switch r.URL.Path {
			case "/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/2fa/verify", "/api/v1/auth/password/forgot", "/api/v1/auth/password/reset", "/api/v1/auth/qr/start", "/api/v1/auth/qr/poll", "/api/v1/oauth/token":
				writeError(w, 403, "mango_required", "Вход доступен через Mango ID")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

type identityContextKey struct{}
type identitySession struct{ Provider, Issuer, Subject, SID string }

func oidcRandom() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}
func oidcHash(s string) []byte { h := sha256.Sum256([]byte(s)); return h[:] }
func (s *Server) handleIdentityOptions(w http.ResponseWriter, r *http.Request) {
	providers := []map[string]string{}
	for _, id := range []string{"mango", "custom"} {
		if _, ok := s.cfg.Identity.Provider(id); ok {
			label := "Войти через организацию"
			if id == "mango" {
				label = "Войти с Mango ID"
			}
			providers = append(providers, map[string]string{"id": id, "label": label, "url": "/api/v1/auth/oidc/" + id + "/start"})
		}
	}
	_, mangoEnabled := s.cfg.Identity.Provider("mango")
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]any{"local": s.cfg.Identity.LocalAllowed(), "providers": providers, "services": connectedServices(mangoEnabled), "android_lab_url": androidLabURL(mangoEnabled)})
}

// Discovery is lazy: a failed IdP does not prevent standalone/local server startup.
func (s *Server) handleOIDC(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	id := chi.URLParam(r, "provider")
	cfg, ok := s.cfg.Identity.Provider(id)
	if !ok {
		writeError(w, 404, "provider_disabled", "Провайдер отключён")
		return
	}
	client, clientErr := identityClient(cfg)
	if clientErr != nil {
		http.Error(w, "invalid identity transport", http.StatusServiceUnavailable)
		return
	}
	ctx := oidc.ClientContext(r.Context(), client)
	provider, err := oidc.NewProvider(ctx, cfg.Issuer)
	if err != nil {
		writeError(w, 503, "provider_unavailable", "Сервис входа временно недоступен")
		return
	}
	endpoint := provider.Endpoint()
	for _, raw := range []string{endpoint.AuthURL, endpoint.TokenURL} {
		u, e := url.Parse(raw)
		if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
			writeError(w, 503, "provider_invalid", "Некорректная конфигурация провайдера")
			return
		}
	}
	oauth := oauth2.Config{ClientID: cfg.ClientID, ClientSecret: cfg.ClientSecret, Endpoint: endpoint, RedirectURL: s.cfg.AppURL + "/api/v1/auth/oidc/" + id + "/callback", Scopes: []string{oidc.ScopeOpenID, "profile", "email"}}
	cookieName := "__Host-social_oidc_" + id
	if !s.cfg.CookieSecure {
		cookieName = "social_oidc_" + id
	}
	if chi.URLParam(r, "action") == "start" {
		mobile, mobileErr := mobileParameters(r.URL.Query())
		if mobileErr != nil || (mobile.Challenge != "" && id != "mango") {
			writeError(w, 400, "invalid_mobile_login", "Повторите вход с Mango ID")
			return
		}
		state, browser, nonce, verifier := oidcRandom(), oidcRandom(), oidcRandom(), oauth2.GenerateVerifier()
		if err = s.store.SaveOIDCTransaction(ctx, oidcHash(state), oidcHash(browser), id, nonce, verifier); err != nil {
			s.internalError(w, r, err)
			return
		}
		if mobile.Challenge != "" {
			if _, err = s.store.Pool().Exec(ctx, `INSERT INTO mobile_oidc_flows(state_hash,challenge,client_state) VALUES($1,$2,$3)`, oidcHash(state), mobile.Challenge, mobile.State); err != nil {
				s.internalError(w, r, err)
				return
			}
		}
		// #nosec G124 -- Secure follows validated TLS deployment configuration; HTTP is supported only for explicit local development.
		http.SetCookie(w, &http.Cookie{Name: cookieName, Value: browser, Path: "/", HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: 300})
		options := []oauth2.AuthCodeOption{oidc.Nonce(nonce), oauth2.S256ChallengeOption(verifier)}
		if mobile.Challenge == "" && r.URL.Query().Get("switch") == "1" {
			options = append(options, oauth2.SetAuthURLParam("prompt", "select_account"))
		}
		http.Redirect(w, r, oauth.AuthCodeURL(state, options...), http.StatusFound)
		return
	}
	if chi.URLParam(r, "action") != "callback" {
		http.NotFound(w, r)
		return
	}
	cookie, err := r.Cookie(cookieName)
	if err != nil || len(r.URL.Query().Get("state")) != 43 {
		writeError(w, 400, "invalid_state", "Запрос входа истёк или недействителен")
		return
	}
	nonce, verifier, linkUser, linkSession, err := s.store.ConsumeOIDCTransaction(ctx, oidcHash(r.URL.Query().Get("state")), oidcHash(cookie.Value), id)
	// #nosec G124 -- Secure follows validated TLS deployment configuration; HTTP is supported only for explicit local development.
	http.SetCookie(w, &http.Cookie{Name: cookieName, Path: "/", HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: -1})
	if err != nil {
		writeError(w, 400, "invalid_state", "Запрос входа истёк или уже использован")
		return
	}
	var mobile mobileLogin
	mobileErr := s.store.Pool().QueryRow(ctx, `DELETE FROM mobile_oidc_flows WHERE state_hash=$1 AND expires_at>now() RETURNING challenge,client_state`, oidcHash(r.URL.Query().Get("state"))).Scan(&mobile.Challenge, &mobile.State)
	if mobileErr != nil && !errors.Is(mobileErr, pgx.ErrNoRows) {
		s.internalError(w, r, mobileErr)
		return
	}
	if mobile.Challenge != "" {
		r = r.WithContext(context.WithValue(r.Context(), mobileLoginKey{}, mobile))
	}
	token, err := oauth.Exchange(ctx, r.URL.Query().Get("code"), oauth2.VerifierOption(verifier))
	if err != nil {
		writeError(w, 401, "oidc_exchange_failed", "Не удалось подтвердить вход")
		return
	}
	raw, _ := token.Extra("id_token").(string)
	verified, err := provider.Verifier(&oidc.Config{ClientID: cfg.ClientID}).Verify(ctx, raw)
	if err != nil || verified == nil || verified.Nonce != nonce || verified.Subject == "" {
		writeError(w, 401, "invalid_identity", "Не удалось подтвердить личность")
		return
	}
	var extra struct {
		SID             string `json:"sid"`
		AuthTime        int64  `json:"auth_time"`
		AuthorizedParty string `json:"azp"`
		NotBefore       int64  `json:"nbf"`
	}
	if verified.Claims(&extra) != nil || (extra.AuthorizedParty != "" && extra.AuthorizedParty != cfg.ClientID) || (len(verified.Audience) > 1 && extra.AuthorizedParty != cfg.ClientID) || extra.NotBefore > time.Now().Unix() {
		writeError(w, 401, "invalid_identity", "Некорректный токен личности")
		return
	}
	if linkUser != 0 {
		if extra.AuthTime < time.Now().Add(-5*time.Minute).Unix() || extra.AuthTime > time.Now().Add(30*time.Second).Unix() {
			writeError(w, 401, "reauth_required", "Recent provider authentication required")
			return
		}
		active, e := s.store.SessionActive(ctx, linkUser, linkSession)
		if e != nil || !active {
			writeError(w, 401, "session_expired", "Linking session expired")
			return
		}
		if e = s.store.LinkOIDCIdentity(ctx, linkUser, linkSession, id, cfg.Issuer, verified.Subject); e != nil {
			writeError(w, 409, "identity_conflict", "Identity already linked or session expired")
			return
		}
		s.event(r, linkUser, "identity_linked")
		http.Redirect(w, r, "/settings", http.StatusSeeOther)
		return
	}
	user, err := s.store.OIDCUser(ctx, id, cfg.Issuer, verified.Subject)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if user.BannedAt != nil {
		writeError(w, 403, "banned", "Аккаунт заблокирован")
		return
	}
	// Existing session writer issues the same local refresh/media cookies used by local auth.
	r = r.WithContext(context.WithValue(r.Context(), identityContextKey{}, identitySession{id, cfg.Issuer, verified.Subject, extra.SID}))
	s.startSession(w, r, user, http.StatusSeeOther)
}
