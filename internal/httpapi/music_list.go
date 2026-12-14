package httpapi

import (
	"errors"
	"net/http"
	"socialnet/internal/musiclist"
	"strconv"
	"strings"
)

func (s *Server) handlePreviewList(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	var req struct {
		ChoiceOffset int    `json:"choice_offset"`
		Format       string `json:"format"`
		Text         string `json:"text"`
		Name         string `json:"name"`
		SourceID     string `json:"source_id"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	// Additional pages are looked up by one artist/title pair from the
	// preview. Never re-download a remote playlist to page through versions.
	if req.ChoiceOffset < 0 || req.ChoiceOffset > 1_000_000 || (req.ChoiceOffset > 0 && req.Format != "json") {
		writeError(w, 422, "invalid_list", "Invalid choice offset")
		return
	}
	var entries []musiclist.Item
	var err error
	switch req.Format {
	case "csv", "json", "m3u", "m3u8", "txt":
		entries, err = musiclist.Parse(req.Format, req.Text)
	default:
		entries, err = musiclist.Public(r.Context(), req.Format, req.SourceID)
	}
	if errors.Is(err, musiclist.ErrProvider) {
		writeError(w, 502, "provider_unavailable", "Public music service unavailable")
		return
	}
	if err != nil {
		writeError(w, 422, "invalid_list", err.Error())
		return
	}
	for n := range entries {
		if entries[n].Kind == "track" && entries[n].Playlist == "" {
			entries[n].Playlist = musiclist.Clean(req.Name)
			if entries[n].Playlist == "" {
				entries[n].Playlist = "SocialNet"
			}
		}
	}
	if err := musiclist.Validate(entries); err != nil {
		writeError(w, 422, "invalid_list", err.Error())
		return
	}
	if req.ChoiceOffset > 0 && (len(entries) != 1 || entries[0].Kind != "track") {
		writeError(w, 422, "invalid_list", "Specify a single track for paging")
		return
	}
	rows, err := s.store.PreviewList(r.Context(), userIDFrom(r.Context()), entries, req.ChoiceOffset)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": rows})
}

func (s *Server) handleApplyList(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	var req struct {
		RequestID string           `json:"request_id"`
		Source    string           `json:"source"`
		Items     []musiclist.Item `json:"items"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if (req.RequestID != "" && !validUUID(req.RequestID)) || strings.TrimSpace(req.Source) == "" || len(req.Source) > 100 || strings.ContainsRune(req.Source, 0) || musiclist.Validate(req.Items) != nil {
		writeError(w, 422, "invalid_list", "Invalid source or items")
		return
	}
	for _, v := range req.Items {
		if v.Kind == "track" && (v.Playlist == "" || (v.TrackID != "" && !validUUID(v.TrackID))) {
			writeError(w, 422, "invalid_list", "Invalid track or playlist")
			return
		}
	}
	rows, err := s.store.SaveList(r.Context(), userIDFrom(r.Context()), req.Source, req.RequestID, req.Items)
	if s.musicImportError(w, r, err) {
		return
	}
	counts := map[string]int{"imported": 0, "missing": 0, "skipped": 0}
	for _, v := range rows {
		counts[v.Status]++
	}
	writeJSON(w, 200, map[string]any{"items": rows, "counts": counts})
}

func (s *Server) handleMusicFavorites(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	owner := userIDFrom(r.Context())
	pool := s.store.Pool()
	ctx := r.Context()
	if r.Method == "POST" {
		var req musiclist.Item
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Validate() != nil || req.Kind == "track" {
			writeError(w, 422, "invalid_favorite", "Invalid favorite")
			return
		}
		_, err := pool.Exec(ctx, `DELETE FROM music_import_favorites WHERE user_id=$1 AND kind=$2 AND lower(artist)=lower($3) AND lower(title)=lower($4)`, owner, req.Kind, req.Artist, req.Title)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	limit := pageParams(r).Limit
	offset := 0
	if raw := r.URL.Query().Get("offset"); raw != "" {
		n, e := strconv.Atoi(raw)
		if e != nil || n < 0 || n > 1000000 {
			writeError(w, 400, "invalid_offset", "Invalid offset")
			return
		}
		offset = n
	}
	rows, err := pool.Query(ctx, `SELECT kind,artist,title FROM music_import_favorites WHERE user_id=$1 ORDER BY created_at DESC,kind,artist,title LIMIT $2 OFFSET $3`, owner, limit+1, offset)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	items := []musiclist.Item{}
	for rows.Next() {
		var v musiclist.Item
		if e := rows.Scan(&v.Kind, &v.Artist, &v.Title); e != nil {
			s.internalError(w, r, e)
			return
		}
		items = append(items, v)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	more := len(items) > limit
	if more {
		items = items[:limit]
	}
	writeJSON(w, 200, map[string]any{"items": items, "more": more})
}
