package httpapi

import (
	"encoding/hex"
	"net/http"
)

func (s *Server) handleRestoreMusicImport(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Key    string `json:"key"`
		SHA    string `json:"source_sha256"`
		Title  string `json:"title"`
		Artist string `json:"artist"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	sha, err := hex.DecodeString(req.SHA)
	title, artist := cleanText(req.Title, 200), cleanText(req.Artist, 200)
	if err != nil || len(sha) != 32 || !vkImportKey.MatchString(req.Key) || title == "" || artist == "" {
		writeError(w, 422, "validation_failed", "valid music import key, SHA-256, title and artist required")
		return
	}
	id, state, err := s.store.RestoreMusicImport(r.Context(), userIDFrom(r.Context()), req.Key, sha, importFingerprint(sha, req.Title, req.Artist))
	if s.musicImportError(w, r, err) {
		return
	}
	out := map[string]any{"key": req.Key, "state": state}
	if state == "imported" {
		t, e := s.store.Track(r.Context(), userIDFrom(r.Context()), id)
		if s.musicImportError(w, r, e) {
			return
		}
		out["track"] = t
	}
	writeJSON(w, 200, out)
}
