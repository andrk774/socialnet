package httpapi

import (
	"errors"
	"net/http"
	"socialnet/internal/store"
)

func (s *Server) handleRecommendationFeedback(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	user := userIDFrom(r.Context())
	if _, err := s.store.PostForViewer(r.Context(), user, id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, 404, "not_found", "post not found")
		} else {
			s.internalError(w, r, err)
		}
		return
	}
	hidden := r.Method == http.MethodPut
	if err := s.store.HideRecommendedPost(r.Context(), user, id, hidden); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"hidden": hidden})
}
