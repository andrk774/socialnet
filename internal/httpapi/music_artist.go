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
	w.Header().Set("Cache-Control", "private, no-store")
	page := map[string]any{"name": name, "items": tracks, "next_offset": next}
	if offset == 0 && len(tracks) > 0 {
		var count, minutes, added, listeners int64
		err = s.store.Pool().QueryRow(r.Context(), `
            WITH catalog AS MATERIALIZED (
                SELECT id,duration_sec,created_at FROM tracks WHERE removed_at IS NULL AND lower(btrim(artist))=lower($1)
            )
            SELECT count(*), (coalesce(sum(duration_sec),0)+59)/60,
             count(*) FILTER (WHERE created_at >= now()-interval '30 days'),
             (SELECT count(DISTINCT x.user_id) FROM track_listens x JOIN catalog t ON t.id=x.track_id
              WHERE x.day BETWEEN (now() AT TIME ZONE 'UTC')::date-29 AND (now() AT TIME ZONE 'UTC')::date)
            FROM catalog`, name).Scan(&count, &minutes, &added, &listeners)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		stats := map[string]int64{"tracks": count, "minutes": minutes, "added_month": added}
		// Suppress small cohorts and round down, never expose individual histories.
		if listeners >= 10 {
			stats["listeners_month"] = listeners / 10 * 10
		}
		page["stats"] = stats
	}
	writeJSON(w, http.StatusOK, page)
}
