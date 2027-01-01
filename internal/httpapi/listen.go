package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"socialnet/internal/store"
)

func (s *Server) handleListen(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	me := userIDFrom(ctx)
	state, err := s.store.ListenState(ctx, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	friends, err := s.store.ListenFriends(ctx, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if friends == nil {
		friends = []store.ListenFriend{}
	}
	writeJSON(w, 200, map[string]any{"state": state, "friends": friends})
}

func (s *Server) handleFriendListen(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if r.URL.Query().Get("status") == "1" {
		status, err := s.store.ProfileMusic(r.Context(), userIDFrom(r.Context()), id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"status": status})
		return
	}
	live, err := s.store.FriendListen(r.Context(), userIDFrom(r.Context()), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "listening session unavailable")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, live)
}

func validListen(v store.ListenSave) bool {
	if len(v.IDs) > 200 || v.Index < 0 || v.Index >= len(v.IDs) || v.PositionMS < 0 || v.PositionMS > 86400000 || (v.Revision != "" && !validUUID(v.Revision)) {
		return false
	}
	if len(v.Poll) > 0 {
		if !v.Sharing || len(v.Poll) < 2 || len(v.Poll) > 3 {
			return false
		}
		seen := map[string]bool{strings.ToLower(v.IDs[v.Index]): true}
		for _, id := range v.Poll {
			key := strings.ToLower(id)
			if !validUUID(id) || seen[key] {
				return false
			}
			seen[key] = true
		}
	}
	for _, id := range v.IDs {
		if !validUUID(id) {
			return false
		}
	}
	return true
}

func (s *Server) handleSaveListen(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	var body store.ListenSave
	if !decodeJSON(w, r, &body) {
		return
	}
	if !validListen(body) {
		writeError(w, 422, "validation_failed", "invalid playback queue or position")
		return
	}
	revision, err := s.store.SaveListen(r.Context(), userIDFrom(r.Context()), body)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, 404, "not_found", "track not found")
	case errors.Is(err, store.ErrListenPrivate):
		writeError(w, 403, "private", "profile or presence hidden")
	case errors.Is(err, store.ErrConflict):
		writeError(w, 409, "conflict", "playback source changed")
	case err != nil:
		s.internalError(w, r, err)
	default:
		writeJSON(w, 200, map[string]string{"revision": revision})
	}
}

func (s *Server) handleClearListen(w http.ResponseWriter, r *http.Request) {
	if err := s.store.ClearListen(r.Context(), userIDFrom(r.Context())); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleListenVotes(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	owner, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	ctx := r.Context()
	me := userIDFrom(ctx)
	var err error
	if r.Method == http.MethodPut {
		var vote struct {
			Round string `json:"round"`
			Track string `json:"track_id"`
		}
		if !decodeJSON(w, r, &vote) {
			return
		}
		if !validUUID(vote.Round) || !validUUID(vote.Track) {
			writeError(w, 422, "validation_failed", "invalid vote")
			return
		}
		if err = s.store.VoteMusic(ctx, me, owner, vote.Round, vote.Track); err == nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
	} else {
		data, readErr := s.store.ListenVotes(ctx, me, owner)
		if readErr == nil {
			writeJSON(w, 200, data)
			return
		}
		err = readErr
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "poll unavailable")
		return
	}
	s.internalError(w, r, err)
}
