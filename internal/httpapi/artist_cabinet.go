package httpapi

import (
	"net/http"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleArtistCabinet(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	if r.Method == http.MethodPut {
		var req struct {
			Name string `json:"name"`
			Bio  string `json:"bio"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		req.Name = strings.TrimSpace(req.Name)
		req.Bio = strings.TrimSpace(req.Bio)
		if req.Name == "" || utf8.RuneCountInString(req.Name) > 100 || utf8.RuneCountInString(req.Bio) > 2000 {
			writeError(w, 422, "validation_failed", "invalid artist profile")
			return
		}
		_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO artist_profiles(user_id,name,bio) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,bio=excluded.bio,updated_at=now()`, me, req.Name, req.Bio)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	var name, bio string
	err := s.store.Pool().QueryRow(r.Context(), `SELECT COALESCE((SELECT name FROM artist_profiles WHERE user_id=$1),''),COALESCE((SELECT bio FROM artist_profiles WHERE user_id=$1),'')`, me).Scan(&name, &bio)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	rows, err := s.store.Pool().Query(r.Context(), `SELECT id::text FROM tracks WHERE uploader_id=$1 AND removed_at IS NULL ORDER BY created_at DESC LIMIT 200`, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			break
		}
		ids = append(ids, id)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	tracks := []any{}
	for _, id := range ids {
		t, e := s.store.Track(r.Context(), me, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		tracks = append(tracks, t)
	}
	writeJSON(w, 200, map[string]any{"registered": name != "", "name": name, "bio": bio, "verified": false, "tracks": tracks})
}
