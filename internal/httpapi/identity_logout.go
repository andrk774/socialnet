package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-chi/chi/v5"
	"net/http"
	"net/url"
	"time"
)

type logoutClaims struct {
	IssuedAt  int64                      `json:"iat"`
	Expires   int64                      `json:"exp"`
	NotBefore int64                      `json:"nbf"`
	JTI       string                     `json:"jti"`
	SID       string                     `json:"sid"`
	Subject   string                     `json:"sub"`
	Nonce     json.RawMessage            `json:"nonce"`
	Events    map[string]json.RawMessage `json:"events"`
}

func validateLogoutClaims(c logoutClaims, now time.Time) error {
	event, ok := c.Events["http://schemas.openid.net/event/backchannel-logout"]
	var object map[string]json.RawMessage
	if !ok || json.Unmarshal(event, &object) != nil || object == nil || len(object) != 0 || len(c.Nonce) > 0 || c.JTI == "" || len(c.JTI) > 512 || (c.SID == "" && c.Subject == "") || c.IssuedAt <= 0 || c.IssuedAt > now.Unix()+30 || c.IssuedAt < now.Unix()-300 || c.NotBefore > now.Unix()+30 || (c.Expires != 0 && c.Expires <= now.Unix()) {
		return errors.New("invalid logout claims")
	}
	return nil
}
func (s *Server) handleOIDCBackchannel(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	cfg, ok := s.cfg.Identity.Provider(chi.URLParam(r, "provider"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	if err := r.ParseForm(); err != nil {
		http.Error(w, "invalid request", 400)
		return
	}
	raw := r.PostForm.Get("logout_token")
	if raw == "" || len(raw) > 32768 {
		http.Error(w, "invalid token", 400)
		return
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
	// Logout tokens need not contain exp. Signature, exact issuer and audience are still verified.
	claims, err := verifyLogoutToken(ctx, p.Verifier(&oidc.Config{ClientID: cfg.ClientID, SkipExpiryCheck: true}), raw, time.Now())
	if err != nil {
		http.Error(w, "invalid logout token", 400)
		return
	}
	if err = s.store.ApplyOIDCLogout(ctx, cfg.Issuer, claims.JTI, claims.SID, claims.Subject); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusOK)
}

// RP logout always revokes the local session first. The client navigates to the returned URL.
func (s *Server) handleOIDCLogout(w http.ResponseWriter, r *http.Request) {
	v := viewerFrom(r.Context())
	if v.API || v.SID == "" {
		http.Error(w, "session required", http.StatusForbidden)
		return
	}
	id, lookupErr := s.store.OIDCSessionProvider(r.Context(), v.SID)
	if _, err := s.store.RevokeSession(r.Context(), v.ID, v.SID); err != nil {
		s.internalError(w, r, err)
		return
	}
	s.clearRefreshCookie(w)
	target := s.cfg.AppURL + "/"
	if lookupErr == nil {
		if cfg, ok := s.cfg.Identity.Provider(id); ok {
			client, clientErr := identityClient(cfg)
			if clientErr != nil {
				http.Error(w, "invalid identity transport", http.StatusServiceUnavailable)
				return
			}
			ctx := oidc.ClientContext(r.Context(), client)
			if p, err := oidc.NewProvider(ctx, cfg.Issuer); err == nil {
				var meta struct {
					End string `json:"end_session_endpoint"`
				}
				if p.Claims(&meta) == nil {
					if u, e := url.Parse(meta.End); e == nil && u.Scheme == "https" && u.Host != "" && u.User == nil && u.Fragment == "" {
						q := u.Query()
						q.Set("client_id", cfg.ClientID)
						q.Set("post_logout_redirect_uri", target)
						u.RawQuery = q.Encode()
						target = u.String()
					}
				}
			}
		}
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]string{"url": target})
}

func verifyLogoutToken(ctx context.Context, verifier *oidc.IDTokenVerifier, raw string, now time.Time) (logoutClaims, error) {
	var claims logoutClaims
	token, err := verifier.Verify(ctx, raw)
	if err != nil {
		return claims, err
	}
	if err = token.Claims(&claims); err != nil {
		return claims, err
	}
	return claims, validateLogoutClaims(claims, now)
}
