package httpapi

import "net/http"

// Only a verified OIDC callback that has issued a new session may render this
// page. A plain redirect leaves the browser's explicit-sign-out flag in place,
// preventing it from restoring the newly issued refresh cookie.
func (s *Server) finishBrowserOIDC(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Вход в SocialNet</title><script type="module" src="/static/app/oidccomplete.js"></script></head><body><p role="status">Вход выполнен. Открываем SocialNet…</p><noscript>Для продолжения включите JavaScript в браузере.</noscript></body></html>`))
}
