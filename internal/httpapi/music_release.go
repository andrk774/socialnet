package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type trackRelease struct {
	Album    string `json:"album"`
	Position int    `json:"position"`
	Explicit bool   `json:"explicit"`
	Adult    bool   `json:"adult"`
}

func (s *Server) handleTrackRelease(w http.ResponseWriter, r *http.Request) {
	t, ok := s.trackParam(w, r)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	me := userIDFrom(r.Context())
	ctx, pool := r.Context(), s.store.Pool()
	var release trackRelease
	if r.Method == http.MethodPut {
		if t.UploaderID != me {
			writeError(w, 403, "forbidden", "only the uploader may edit this release")
			return
		}
		if !decodeJSON(w, r, &release) {
			return
		}
		release.Album = strings.TrimSpace(release.Album)
		if utf8.RuneCountInString(release.Album) > 120 || strings.IndexFunc(release.Album, unicode.IsControl) >= 0 || release.Position < 0 || release.Position > 999 {
			writeError(w, 422, "validation_failed", "invalid release")
			return
		}
		if release.Album == "" {
			release.Position = 0
		}
		_, err := pool.Exec(ctx, `INSERT INTO track_releases(track_id,album,position,explicit,adult) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(track_id) DO UPDATE SET album=excluded.album,position=excluded.position,explicit=excluded.explicit,adult=excluded.adult`,
			t.ID, release.Album, release.Position, release.Explicit, release.Adult)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	} else {
		err := pool.QueryRow(ctx, "SELECT album,position,explicit,adult FROM track_releases WHERE track_id=$1", t.ID).
			Scan(&release.Album, &release.Position, &release.Explicit, &release.Adult)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			s.internalError(w, r, err)
			return
		}
	}
	if r.Method == http.MethodGet && r.URL.Query().Get("tracks") == "1" {
		list, err := s.store.AlbumTracks(ctx, me, t.UploaderID, release.Album)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"items": list, "album": release.Album})
		return
	}
	writeJSON(w, 200, release)
}
