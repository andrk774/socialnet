package httpapi

import (
	"net/http"
)

func (s *Server) handleLinkCheck(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var req struct {
		URL string `json:"url"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	result := s.links.Check(r.Context(), req.URL)
	writeJSON(w, 200, result)
}
