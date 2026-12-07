package httpapi

import "net/http"

func (s *Server) handleMusicCatalog(w http.ResponseWriter, r *http.Request) {
	tracks, err := s.store.MusicCatalog(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": tracks})
}
