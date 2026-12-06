package httpapi

import "net/http"

func (s *Server) handleStoryPreferences(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		var audience string
		err := s.store.Pool().QueryRow(r.Context(), `SELECT COALESCE((SELECT audience FROM story_preferences WHERE user_id=$1),'everyone')`, me).Scan(&audience)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]string{"audience": audience})
		return
	}
	var req struct {
		Audience string `json:"audience"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Audience != "everyone" && req.Audience != "friends" && req.Audience != "only_me" {
		writeFieldErrors(w, 422, "validation_failed", "invalid audience", map[string]string{"audience": "choose everyone, friends or only_me"})
		return
	}
	_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO story_preferences(user_id,audience) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET audience=excluded.audience`, me, req.Audience)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]string{"audience": req.Audience})
}
