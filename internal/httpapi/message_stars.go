package httpapi

import (
	"errors"
	"net/http"

	"socialnet/internal/store"
)

func (s *Server) handleMessageStars(w http.ResponseWriter, r *http.Request) {
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	ids, err := s.store.MessageStars(r.Context(), userIDFrom(r.Context()), conv.ID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"message_ids": ids})
}

func (s *Server) handleSetMessageStar(w http.ResponseWriter, r *http.Request) {
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	mid, ok := pathID(w, r, "mid")
	if !ok {
		return
	}
	user := userIDFrom(r.Context())
	important := r.Method == http.MethodPut
	err := s.store.SetMessageStar(r.Context(), user, conv.ID, mid, important)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "message not found in conversation")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	// A private mark must never be broadcast to other conversation members.
	s.hub.Publish(user, "message_star", map[string]any{"conversation_id": conv.ID, "message_id": mid, "important": important})
	w.WriteHeader(http.StatusNoContent)
}
