package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"socialnet/internal/store"
)

type playlistOrderRequest struct {
	ExpectedIDs []string `json:"expected_ids"`
	TrackIDs    []string `json:"track_ids"`
}

func validPlaylistOrder(req *playlistOrderRequest) bool {
	if req.ExpectedIDs == nil || req.TrackIDs == nil || len(req.ExpectedIDs) > 1000 || len(req.ExpectedIDs) != len(req.TrackIDs) {
		return false
	}
	members := make(map[string]bool, len(req.ExpectedIDs))
	for i, id := range req.ExpectedIDs {
		id = strings.ToLower(id)
		if !validUUID(id) || members[id] {
			return false
		}
		members[id] = true
		req.ExpectedIDs[i] = id
	}
	for i, id := range req.TrackIDs {
		id = strings.ToLower(id)
		if !members[id] {
			return false
		}
		delete(members, id)
		req.TrackIDs[i] = id
	}
	return len(members) == 0
}

func (s *Server) handleReorderPlaylist(w http.ResponseWriter, r *http.Request) {
	pl, ok := s.playlist(w, r, true)
	if !ok {
		return
	}
	var req playlistOrderRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validPlaylistOrder(&req) {
		writeError(w, http.StatusBadRequest, "invalid_order", "track_ids must be a permutation of expected_ids (up to 1000 unique tracks)")
		return
	}
	err := s.store.ReorderPlaylist(r.Context(), userIDFrom(r.Context()), pl.ID, req.ExpectedIDs, req.TrackIDs)
	switch {
	case errors.Is(err, store.ErrPlaylistOrderConflict):
		writeError(w, http.StatusConflict, "playlist_changed", "playlist changed; reload before reordering")
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "playlist not found")
	case err != nil:
		s.internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
