package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"
)

// track_listens is unique per track, listener and UTC day. A count of plays
// or minutes would overstate the precision of these records.
func (s *Server) musicYear(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	now := time.Now().UTC().Year()
	year := now
	if value := r.URL.Query().Get("year"); value != "" {
		n, err := strconv.Atoi(value)
		if err != nil || n < 2000 || n > now {
			writeError(w, 422, "validation", "Некорректный год.")
			return
		}
		year = n
	}
	var result json.RawMessage
	err := s.store.Pool().QueryRow(r.Context(), `
 WITH entries AS MATERIALIZED (
  SELECT t.id,t.title,t.artist,x.day FROM track_listens x JOIN tracks t ON t.id=x.track_id
  WHERE x.user_id=$1 AND t.removed_at IS NULL AND x.day>=make_date($2,1,1) AND x.day<make_date($2+1,1,1)
 ), top_tracks AS (
  SELECT id,title,artist,count(*) AS days FROM entries GROUP BY id,title,artist
  ORDER BY days DESC,id LIMIT 10
 ), top_artists AS (
  SELECT btrim(artist) AS artist,count(DISTINCT day) AS days FROM entries WHERE btrim(artist)<>''
  GROUP BY btrim(artist) ORDER BY days DESC,artist LIMIT 5
 )
 SELECT json_build_object('year',$2::int,'days',count(DISTINCT day),'tracks',count(DISTINCT id),
 'top_tracks',COALESCE((SELECT json_agg(t ORDER BY t.days DESC,t.id) FROM top_tracks t),'[]'::json),
 'top_artists',COALESCE((SELECT json_agg(a ORDER BY a.days DESC,a.artist) FROM top_artists a),'[]'::json))
 FROM entries`, userIDFrom(r.Context()), year).Scan(&result)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
