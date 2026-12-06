package httpapi

import "net/http"

// This cookie is accepted only by read-only photo/video routes, never by API mutations.
func (s *Server) setMediaCookie(w http.ResponseWriter, token string, maxAge int) {
	http.SetCookie(w, &http.Cookie{Name: "media_access", Value: token, Path: "/video/", HttpOnly: true, // #nosec G124 -- Secure is configured for HTTPS; false supports explicitly configured local HTTP, as with auth cookies.
		Secure: s.cfg.CookieSecure, SameSite: http.SameSiteStrictMode, MaxAge: maxAge})
	http.SetCookie(w, &http.Cookie{Name: "media_access", Value: token, Path: "/media/", HttpOnly: true, // #nosec G124 -- Secure is configured for HTTPS; false supports explicitly configured local HTTP, as with auth cookies.
		Secure: s.cfg.CookieSecure, SameSite: http.SameSiteStrictMode, MaxAge: maxAge})
}

// Public videos remain playable by guests. Authenticated requests use the same
// verified identity as photos, including for friends-only and private videos.
func (s *Server) videoMediaAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, cookieErr := r.Cookie("media_access")
		if cookieErr == nil || r.Header.Get("Authorization") != "" {
			s.mediaAuth(next).ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) mediaAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Add("Vary", "Cookie")
		w.Header().Add("Vary", "Authorization")
		if r.Header.Get("Authorization") == "" {
			if c, err := r.Cookie("media_access"); err == nil {
				r = r.Clone(r.Context())
				r.Header.Set("Authorization", "Bearer "+c.Value)
			}
		}
		s.requireAuth(next).ServeHTTP(w, r)
	})
}
