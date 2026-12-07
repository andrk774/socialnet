package httpapi

import (
	"net/http"
	"net/url"
	"strings"
)

func hasLocalPassword(hash string) bool { return hash != "" && !strings.HasPrefix(hash, "!") }

// Passwords belonging to an identity provider are verified by that provider only.
func (s *Server) handleSecurityMethods(w http.ResponseWriter, r *http.Request) {
	user, err := s.store.UserByID(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var mangoLinked bool
	if err = s.store.Pool().QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM identity_links WHERE local_user_id=$1 AND provider_id='mango')`, user.ID).Scan(&mangoLinked); err != nil {
		s.internalError(w, r, err)
		return
	}
	accountURL := ""
	if cfg, ok := s.cfg.Identity.Provider("mango"); ok && mangoLinked {
		if u, e := url.Parse(cfg.Issuer); e == nil && u.Scheme == "https" && u.Host != "" && u.User == nil && u.RawQuery == "" && u.Fragment == "" {
			u.Path = strings.TrimRight(u.Path, "/") + "/account/account-security/signing-in"
			accountURL = u.String()
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"local_password": hasLocalPassword(user.PasswordHash), "mango_linked": mangoLinked, "mango_security_url": accountURL})
}
