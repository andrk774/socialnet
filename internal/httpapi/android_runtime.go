package httpapi

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
)

var runtimeID = regexp.MustCompile(`^[a-f0-9]{64}$`)
var runtimeHTTP = &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func runtimeSubject(key, value string) string {
	h := hmac.New(sha256.New, []byte(key))
	h.Write([]byte(value))
	return hex.EncodeToString(h.Sum(nil))
}

// Every heartbeat re-enters requireAuth: revoked/banned sessions cannot renew a lease.
func (s *Server) handleAndroidRuntime(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	cfg := s.cfg.AndroidRuntime
	if !cfg.Enabled(strconv.FormatInt(id, 10)) {
		if r.Method == http.MethodGet {
			writeJSON(w, 200, map[string]bool{"available": false})
			return
		}
		writeError(w, 503, "android_unavailable", "Сервер Android не подключён к этому приложению")
		return
	}
	v := viewerFrom(r.Context())
	if v.API || v.SID == "" {
		writeError(w, 403, "session_required", "Войдите в SocialNet для запуска Android")
		return
	}
	var accessible bool
	err := s.store.Pool().QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM oauth_apps a JOIN users u ON u.id=a.owner_id LEFT JOIN app_listings l ON l.app_id=a.id WHERE a.id=$1 AND u.banned_at IS NULL AND (l.published OR a.owner_id=$2 OR EXISTS(SELECT 1 FROM app_editors e WHERE e.app_id=a.id AND e.user_id=$2 AND e.accepted)))`, id, v.ID).Scan(&accessible)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !accessible {
		writeError(w, 404, "not_found", "Приложение недоступно")
		return
	}
	policy, err := s.loadAndroidPolicy(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.Method == http.MethodGet {
		caps, capErr := s.androidCapabilities(r.Context())
		writeJSON(w, 200, map[string]bool{"available": policy.Enabled && capErr == nil && caps.Available && caps.KVM.Available, "root_available": capErr == nil && rootAvailable(policy, caps, strconv.FormatInt(id, 10))})
		return
	}
	if !policy.Enabled && r.Method != http.MethodDelete {
		writeError(w, 403, "android_disabled", "Запуск Android отключён")
		return
	}
	root := false
	if r.Method == http.MethodPost && chi.URLParam(r, "session") == "" {
		var input struct {
			Root bool `json:"root"`
		}
		if r.ContentLength != 0 && !decodeJSON(w, r, &input) {
			return
		}
		root = input.Root
		if root {
			caps, capErr := s.androidCapabilities(r.Context())
			if capErr != nil || !rootAvailable(policy, caps, strconv.FormatInt(id, 10)) {
				writeError(w, 403, "root_unavailable", "Root внутри Android сейчас недоступен")
				return
			}
		}
	}
	path := "/v1/health"
	body := []byte(nil)
	method := r.Method
	if method != http.MethodGet {
		path = "/v1/sessions"
		if session := chi.URLParam(r, "session"); session != "" {
			if !runtimeID.MatchString(session) {
				writeError(w, 404, "not_found", "Сессия недоступна")
				return
			}
			path += "/" + session
		}
		body, _ = json.Marshal(map[string]any{"app": strconv.FormatInt(id, 10), "owner": runtimeSubject(cfg.Key, "user:"+strconv.FormatInt(v.ID, 10)), "login": runtimeSubject(cfg.Key, "session:"+v.SID), "root": root})
	}
	// #nosec G704 -- origin is operator configuration; path is fixed with a validated hex session ID, and redirects are disabled.
	req, err := http.NewRequestWithContext(r.Context(), method, cfg.URL+path, bytes.NewReader(body))
	if err != nil {
		writeError(w, 503, "android_unavailable", "Сервер Android недоступен")
		return
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Key)
	req.Header.Set("Content-Type", "application/json")
	// #nosec G704 -- operator-configured runtime origin only; fixed paths/validated session ID and no redirects.
	res, err := runtimeHTTP.Do(req)
	if err != nil {
		writeError(w, 503, "android_unavailable", "Не удалось подключиться к серверу Android")
		return
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		code := http.StatusServiceUnavailable
		if res.StatusCode == 404 {
			code = 404
		}
		if res.StatusCode == 409 || res.StatusCode == 429 {
			code = 409
		}
		writeError(w, code, "android_unavailable", map[int]string{404: "Сессия завершена", 409: "Все Android-сессии заняты. Завершите предыдущую или попробуйте позже.", 503: "Сервер Android пока не готов к запуску"}[code])
		return
	}
	var out struct {
		Available bool   `json:"available"`
		ID        string `json:"id"`
		State     string `json:"state"`
		ViewURL   string `json:"view_url,omitempty"`
		ExpiresAt string `json:"expires_at,omitempty"`
	}
	if err = json.NewDecoder(io.LimitReader(res.Body, 16384)).Decode(&out); err != nil {
		writeError(w, 502, "android_response", "Некорректный ответ Android-сервера")
		return
	}
	if out.ViewURL != "" {
		target, e := url.Parse(out.ViewURL)
		base, _ := url.Parse(cfg.URL)
		if e != nil || target.Scheme != "https" || target.Host != base.Host || target.User != nil || !runtimeID.MatchString(out.ID) || target.Path != "/s/"+out.ID+"/vnc.html" {
			writeError(w, 502, "android_response", "Некорректный адрес Android-сессии")
			return
		}
	}
	writeJSON(w, 200, out)
}
