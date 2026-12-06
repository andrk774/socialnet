package httpapi

import (
	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-chi/chi/v5"
	"golang.org/x/oauth2"
	"net/http"
	"net/url"
)

// POST requires an existing local session plus fresh password and local MFA proof.
// The five-minute browser-bound transaction carries the local ID; no email/name matching.
func (s *Server) handleOIDCLink(w http.ResponseWriter, r *http.Request) {
	v := viewerFrom(r.Context())
	if v.API || v.SID == "" {
		http.Error(w, "local session required", http.StatusForbidden)
		return
	}
	id := chi.URLParam(r, "provider")
	cfg, ok := s.cfg.Identity.Provider(id)
	if !ok {
		http.NotFound(w, r)
		return
	}
	var in struct {
		Password string `json:"password"`
		Code     string `json:"code"`
		Backup   string `json:"backup_code"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	if !s.checkPassword(w, r, v.ID, in.Password) {
		return
	}
	user, err := s.store.UserByID(r.Context(), v.ID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if user.TOTPEnabledAt != nil {
		valid, e := s.checkSecondFactor(r, user, in.Code, in.Backup)
		if e != nil || !valid {
			writeError(w, 403, "mfa_required", "Valid second factor required")
			return
		}
	}
	client, clientErr := identityClient(cfg)
	if clientErr != nil {
		http.Error(w, "invalid identity transport", http.StatusServiceUnavailable)
		return
	}
	ctx := oidc.ClientContext(r.Context(), client)
	p, err := oidc.NewProvider(ctx, cfg.Issuer)
	if err != nil {
		http.Error(w, "provider unavailable", http.StatusServiceUnavailable)
		return
	}
	endpoint := p.Endpoint()
	u, e := url.Parse(endpoint.AuthURL)
	if e != nil || u.Scheme != "https" || u.Host == "" || u.User != nil {
		http.Error(w, "invalid provider", http.StatusServiceUnavailable)
		return
	}
	state, browser, nonce, verifier := oidcRandom(), oidcRandom(), oidcRandom(), oauth2.GenerateVerifier()
	if err = s.store.SaveOIDCLinkTransaction(ctx, oidcHash(state), oidcHash(browser), id, nonce, verifier, v.ID, v.SID); err != nil {
		s.internalError(w, r, err)
		return
	}
	name := "social_oidc_" + id
	if s.cfg.CookieSecure {
		name = "__Host-" + name
	}
	http.SetCookie(w, &http.Cookie{Name: name, Value: browser, Path: "/", HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: 300}) // #nosec G124 -- Secure defaults to true; explicit HTTP development follows CookieSecure. HttpOnly and SameSite are set.
	o := oauth2.Config{ClientID: cfg.ClientID, Endpoint: endpoint, RedirectURL: s.cfg.AppURL + "/api/v1/auth/oidc/" + id + "/callback", Scopes: []string{oidc.ScopeOpenID, "profile", "email"}}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]string{"url": o.AuthCodeURL(state, oidc.Nonce(nonce), oauth2.S256ChallengeOption(verifier), oauth2.SetAuthURLParam("prompt", "login"), oauth2.SetAuthURLParam("max_age", "0"))})
}
