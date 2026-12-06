package httpapi

import "net/http"

func (s *Server) handleTrackListen(w http.ResponseWriter, r *http.Request) {
	t, ok := s.trackParam(w, r)
	if !ok {
		return
	}
	_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO track_listens(track_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, t.ID, userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Lifetime video counters predate timestamped listening events. Do not pretend
// they can be filtered to a historical date range.
func (s *Server) handleMediaAnalytics(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	query := `SELECT v.id::text,v.title,''::text,
 (SELECT count(*) FROM video_views x WHERE x.video_id=v.id),
 (SELECT count(*) FROM video_views x WHERE x.video_id=v.id),
 COALESCE((SELECT sum(watched_sec) FROM video_progress p WHERE p.video_id=v.id),0)::float8
 FROM videos v WHERE v.status='ready' ORDER BY 4 DESC,v.created_at DESC,v.id LIMIT 50`
	if kind == "audio" {
		query = `SELECT t.id::text,t.title,t.artist,
  (SELECT count(*) FROM track_listens x WHERE x.track_id=t.id),
  (SELECT count(DISTINCT user_id) FROM track_listens x WHERE x.track_id=t.id),
  (SELECT count(*) FROM user_tracks x WHERE x.track_id=t.id)::float8
  FROM tracks t WHERE t.removed_at IS NULL ORDER BY 4 DESC,6 DESC,t.created_at DESC,t.id LIMIT 50`
	} else if kind != "video" {
		writeError(w, 400, "invalid_kind", "kind must be video or audio")
		return
	}
	rows, err := s.store.Pool().Query(r.Context(), query)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	type item struct {
		ID     string  `json:"id"`
		Title  string  `json:"title"`
		Artist string  `json:"artist"`
		Count  int64   `json:"count"`
		People int64   `json:"people"`
		Extra  float64 `json:"extra"`
	}
	items := []item{}
	for rows.Next() {
		var v item
		if err = rows.Scan(&v.ID, &v.Title, &v.Artist, &v.Count, &v.People, &v.Extra); err != nil {
			s.internalError(w, r, err)
			return
		}
		items = append(items, v)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]any{"items": items})
}
