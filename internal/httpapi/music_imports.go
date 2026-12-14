package httpapi

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"

	"github.com/go-chi/chi/v5"
	"socialnet/internal/store"
)

var vkImportKey = regexp.MustCompile(`^vk:-?[0-9]{1,20}_[0-9]{1,20}$`)
var fileImportKey = regexp.MustCompile(`^file:[a-f0-9]{64}$`)
var playlistImportKey = regexp.MustCompile(`^(vk|package)-playlist:[a-f0-9]{64}$`)

func importFingerprint(sha []byte, title, artist string) []byte {
	b, _ := json.Marshal([]any{sha, title, artist})
	sum := sha256.Sum256(b)
	return sum[:]
}

func (s *Server) handleMusicImportCapabilities(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"version": 1, "features": []string{"playlist_identity", "inspect", "duplicates", "source_hash_restore", "list_preview", "file_receipts"}, "minimum_extension": "0.1.44"})
}
func (s *Server) handleImportedTrack(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	if !vkImportKey.MatchString(key) && !fileImportKey.MatchString(key) {
		writeError(w, 400, "invalid_import_key", "invalid music import key")
		return
	}
	owner := userIDFrom(r.Context())
	id, err := s.store.ImportedTrack(r.Context(), owner, key, nil)
	if s.musicImportError(w, r, err) {
		return
	}
	s.writeImportedTrack(w, r, id, http.StatusOK)
}
func (s *Server) writeImportedTrack(w http.ResponseWriter, r *http.Request, id string, status int) {
	t, err := s.store.Track(r.Context(), userIDFrom(r.Context()), id)
	if err == nil && t.Removed {
		writeError(w, 410, "removed_track", "imported track is no longer available")
		return
	}
	if s.musicImportError(w, r, err) {
		return
	}
	writeJSON(w, status, t)
}
func (s *Server) musicImportError(w http.ResponseWriter, r *http.Request, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, store.ErrNotFound):
		writeError(w, 404, "not_found", "import or owned resource not found")
	case errors.Is(err, store.ErrImportConflict):
		writeError(w, 409, "import_conflict", "import key already belongs to different content")
	case errors.Is(err, store.ErrPlaylistLimit):
		writeError(w, 422, "playlist_limit", "playlist may contain at most 1000 tracks")
	default:
		s.internalError(w, r, err)
	}
	return true
}
func (s *Server) handleSyncImportedPlaylist(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Key         string   `json:"import_key"`
		Title       string   `json:"title"`
		PreviousKey string   `json:"previous_import_key"`
		LegacyID    int64    `json:"playlist_id"`
		Tracks      []string `json:"track_ids"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	title := cleanText(req.Title, 100)
	if (req.PreviousKey != "" && !playlistImportKey.MatchString(req.PreviousKey)) || !playlistImportKey.MatchString(req.Key) || title == "" || req.LegacyID < 0 || len(req.Tracks) > 1000 {
		writeError(w, 422, "validation_failed", "invalid playlist import")
		return
	}
	seen := map[string]bool{}
	for _, id := range req.Tracks {
		if !validUUID(id) || seen[id] {
			writeError(w, 422, "validation_failed", "invalid or repeated track ID")
			return
		}
		seen[id] = true
	}
	id, err := s.store.SyncImportedPlaylist(r.Context(), userIDFrom(r.Context()), req.Key, title, req.PreviousKey, req.LegacyID, req.Tracks)
	if s.musicImportError(w, r, err) {
		return
	}
	writeJSON(w, 200, map[string]int64{"id": id})
}

// Inspect is read-only, bounded and returns only the requesting user's receipts.
func (s *Server) handleInspectMusicImport(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Items []struct {
			Key string `json:"key"`
			ID  string `json:"track_id"`
		} `json:"items"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if len(req.Items) > 100 {
		writeError(w, 422, "validation_failed", "at most 100 items")
		return
	}
	for _, v := range req.Items {
		if !vkImportKey.MatchString(v.Key) || (v.ID != "" && !validUUID(v.ID)) {
			writeError(w, 422, "validation_failed", "invalid import identity")
			return
		}
	}
	owner := userIDFrom(r.Context())
	out := []map[string]any{}
	for _, v := range req.Items {
		id, err := s.store.ImportedTrack(r.Context(), owner, v.Key, nil)
		if errors.Is(err, store.ErrNotFound) {
			id = v.ID
			err = nil
		}
		if s.musicImportError(w, r, err) {
			return
		}
		item := map[string]any{"key": v.Key, "state": "new"}
		if id != "" {
			id, err = s.store.ResolveImportAlias(r.Context(), owner, id)
			if s.musicImportError(w, r, err) {
				return
			}
			t, e := s.store.Track(r.Context(), owner, id)
			if e != nil && !errors.Is(e, store.ErrNotFound) {
				s.internalError(w, r, e)
				return
			}
			if e == nil && t.UploaderID == owner {
				if t.Removed {
					item["state"] = "removed"
				} else {
					item["state"] = "imported"
					item["track"] = t
				}
			}
		}
		out = append(out, item)
	}
	writeJSON(w, 200, map[string]any{"items": out})
}
func (s *Server) handleDuplicateMusic(w http.ResponseWriter, r *http.Request) {
	groups, more, err := s.store.DuplicateMusic(r.Context(), userIDFrom(r.Context()))
	if s.musicImportError(w, r, err) {
		return
	}
	writeJSON(w, 200, map[string]any{"groups": groups, "more": more})
}
func (s *Server) handleMergeDuplicateMusic(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Keep       string   `json:"keep_id"`
		Duplicates []string `json:"duplicate_ids"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validUUID(req.Keep) || len(req.Duplicates) < 1 || len(req.Duplicates) > 49 {
		writeError(w, 422, "validation_failed", "invalid duplicate selection")
		return
	}
	seen := map[string]bool{req.Keep: true}
	for _, id := range req.Duplicates {
		if !validUUID(id) || seen[id] {
			writeError(w, 422, "validation_failed", "repeated or invalid track ID")
			return
		}
		seen[id] = true
	}
	err := s.store.MergeDuplicateMusic(r.Context(), userIDFrom(r.Context()), req.Keep, req.Duplicates)
	if s.musicImportError(w, r, err) {
		return
	}
	writeJSON(w, 200, map[string]any{"id": req.Keep, "merged": len(req.Duplicates), "originals_preserved": true})
}
