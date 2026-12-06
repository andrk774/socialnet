package httpapi

import (
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleMusicArtist(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimSpace(r.URL.Query().Get("name"))
	offset := 0
	var err error
	if value := r.URL.Query().Get("offset"); value != "" {
		offset, err = strconv.Atoi(value)
	}
	if name == "" || utf8.RuneCountInString(name) > 256 || err != nil || offset < 0 || offset > 100000 {
		writeError(w, 422, "validation_failed", "invalid artist or offset")
		return
	}
	const pageSize = 50
	tracks, err := s.store.ArtistTracks(r.Context(), userIDFrom(r.Context()), name, offset, pageSize+1)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var next *int
	if len(tracks) > pageSize {
		tracks = tracks[:pageSize]
		value := offset + pageSize
		next = &value
	}
	writeJSON(w, http.StatusOK, map[string]any{"name": name, "items": tracks, "next_offset": next})
}
