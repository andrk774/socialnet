package httpapi

import "net/http"

func (s *Server) handlePublicPosts(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	owner := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		review, err := s.store.ReviewPublicPosts(r.Context(), owner)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, review)
		return
	}
	var input struct {
		Revision string `json:"revision"`
		Confirm  bool   `json:"confirm"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if !input.Confirm || len(input.Revision) != 64 {
		writeError(w, http.StatusUnprocessableEntity, "confirmation_required", "Сначала проверьте список записей и подтвердите изменение.")
		return
	}
	count, err := s.store.RestrictPublicPosts(r.Context(), owner, input.Revision)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if count == 0 {
		writeError(w, http.StatusConflict, "public_posts_changed", "Список записей изменился. Проверьте его ещё раз.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]int64{"changed": count})
}
