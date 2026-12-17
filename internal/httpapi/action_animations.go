package httpapi

import (
	"context"
	"net/http"
)

type actionAnimations struct {
	Heart       string `json:"heart"`
	Bookmark    string `json:"bookmark"`
	CursorTrail bool   `json:"cursor_trail"`
	Revision    int64  `json:"revision"`
}

// Fetch the private preferences with the existing profile query.
func (s *Server) accountPreferences(ctx context.Context, id int64) (bool, actionAnimations, error) {
	var enabled bool
	var a actionAnimations
	err := s.store.Pool().QueryRow(ctx, `
        SELECT EXISTS (SELECT 1 FROM search_history_preferences WHERE user_id=$1),
               COALESCE(a.heart,'classic'), COALESCE(a.bookmark,'classic'), COALESCE(a.cursor_trail,false), COALESCE(a.revision,0)
        FROM (SELECT $1::bigint AS user_id) me
        LEFT JOIN user_action_animations a USING (user_id)`, id).Scan(&enabled, &a.Heart, &a.Bookmark, &a.CursorTrail, &a.Revision)
	return enabled, a, err
}

func (s *Server) handleActionAnimations(w http.ResponseWriter, r *http.Request) {
	id := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		_, a, err := s.accountPreferences(r.Context(), id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, a)
		return
	}
	var req struct {
		Heart       *string `json:"heart"`
		Bookmark    *string `json:"bookmark"`
		CursorTrail *bool   `json:"cursor_trail"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	errs := map[string]string{}
	if req.Heart == nil && req.Bookmark == nil && req.CursorTrail == nil {
		errs["animations"] = "choose at least one effect"
	}
	allowed := []string{"classic", "spark", "glow", "bubbles", "off"}
	oneOf(errs, "heart", req.Heart, allowed...)
	oneOf(errs, "bookmark", req.Bookmark, allowed...)
	if len(errs) > 0 {
		writeFieldErrors(w, http.StatusUnprocessableEntity, "validation_failed", "invalid input", errs)
		return
	}

	// Concurrent edits on different devices should keep the untouched field.
	var a actionAnimations
	err := s.store.Pool().QueryRow(r.Context(), `
        INSERT INTO user_action_animations AS a (user_id,heart,bookmark,cursor_trail)
        VALUES ($1,COALESCE($2::text,'classic'),COALESCE($3::text,'classic'),COALESCE($4::boolean,false))
        ON CONFLICT (user_id) DO UPDATE SET
            heart=COALESCE($2,a.heart), bookmark=COALESCE($3,a.bookmark),
            cursor_trail=COALESCE($4,a.cursor_trail), revision=a.revision+1
        RETURNING heart,bookmark,cursor_trail,revision`, id, req.Heart, req.Bookmark, req.CursorTrail).Scan(&a.Heart, &a.Bookmark, &a.CursorTrail, &a.Revision)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.hub.Publish(id, "action_animations", map[string]any{"user_id": id, "animations": a})
	writeJSON(w, http.StatusOK, a)
}
