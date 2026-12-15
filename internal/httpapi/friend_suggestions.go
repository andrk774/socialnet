package httpapi

import "net/http"

func (s *Server) handleFriendSuggestions(w http.ResponseWriter, r *http.Request) {
	out, err := s.store.FriendSuggestions(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": out})
}
