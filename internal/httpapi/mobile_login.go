package httpapi

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
)

type mobileLoginKey struct{}
type mobileLogin struct{ Challenge, State string }

var mobileProofRE = regexp.MustCompile(`^[A-Za-z0-9_-]{43,128}$`)

func mobileParameters(q url.Values) (mobileLogin, error) {
	m := mobileLogin{q.Get("mobile_challenge"), q.Get("mobile_state")}
	if m.Challenge == "" && m.State == "" && !q.Has("mobile_challenge") && !q.Has("mobile_state") {
		return m, nil
	}
	if len(q["mobile_challenge"]) != 1 || len(q["mobile_state"]) != 1 || len(m.Challenge) != 43 || !mobileProofRE.MatchString(m.Challenge) || !mobileProofRE.MatchString(m.State) {
		return m, fmt.Errorf("invalid mobile proof")
	}
	return m, nil
}

// Pending refresh credentials are encrypted at rest, and bound to the one-use code.
func (s *Server) mobileCipher() cipher.AEAD {
	key := sha256.Sum256(append([]byte("socialnet-mobile-login-v1:"), s.cfg.JWTSecret...))
	block, _ := aes.NewCipher(key[:])
	a, _ := cipher.NewGCM(block)
	return a
}
func (s *Server) finishMobileLogin(w http.ResponseWriter, r *http.Request, m mobileLogin, refresh string) {
	code := oidcRandom()
	a := s.mobileCipher()
	nonce := make([]byte, a.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		s.internalError(w, r, err)
		return
	}
	sealed := a.Seal(nonce, nonce, []byte(refresh), []byte(code))
	_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO mobile_login_codes(code_hash,challenge,sealed_refresh) VALUES($1,$2,$3)`, oidcHash(code), m.Challenge, sealed)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	// Cleanup is bounded by the normal auth limiter and never touches live codes.
	_, _ = s.store.Pool().Exec(r.Context(), `DELETE FROM mobile_login_codes WHERE expires_at<=now()`)
	_, _ = s.store.Pool().Exec(r.Context(), `DELETE FROM mobile_oidc_flows WHERE expires_at<=now()`)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	http.Redirect(w, r, "com.socialnet.mobile://login?"+url.Values{"code": {code}, "state": {m.State}}.Encode(), http.StatusSeeOther)
}
func (s *Server) handleMobileExchange(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var in struct {
		Code     string `json:"code"`
		Verifier string `json:"verifier"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	if len(in.Code) != 43 || !mobileProofRE.MatchString(in.Code) || !mobileProofRE.MatchString(in.Verifier) {
		writeError(w, 400, "invalid_proof", "Повторите вход с Mango ID")
		return
	}
	challenge := base64.RawURLEncoding.EncodeToString(oidcHash(in.Verifier))
	var sealed []byte
	err := s.store.Pool().QueryRow(r.Context(), `DELETE FROM mobile_login_codes WHERE code_hash=$1 AND challenge=$2 AND expires_at>now() RETURNING sealed_refresh`, oidcHash(in.Code), challenge).Scan(&sealed)
	if err != nil {
		writeError(w, 401, "invalid_code", "Вход истёк или уже завершён. Повторите вход")
		return
	}
	a := s.mobileCipher()
	if len(sealed) < a.NonceSize() {
		writeError(w, 401, "invalid_code", "Повторите вход")
		return
	}
	refresh, err := a.Open(nil, sealed[:a.NonceSize()], sealed[a.NonceSize():], []byte(in.Code))
	if err != nil {
		writeError(w, 401, "invalid_code", "Повторите вход")
		return
	}
	// Reuse refresh validation and rotation: revoked/banned sessions cannot be redeemed.
	r = r.Clone(r.Context())
	r.Header = r.Header.Clone()
	r.Header.Del("Cookie")
	r.AddCookie(&http.Cookie{Name: s.refreshCookieName(), Value: string(refresh)}) // #nosec G124 -- request cookie used internally by refresh validation; never sent as a Set-Cookie to a browser.
	s.refreshLogin(w, r, true)
}
