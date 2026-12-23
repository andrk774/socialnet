package httpapi

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"socialnet/internal/emoji"
	"socialnet/internal/store"
)

var messagePalette = emoji.Reactions

func (s *Server) handleMessageReactions(w http.ResponseWriter, r *http.Request) {
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	var ids []int64
	for _, part := range strings.Split(r.URL.Query().Get("ids"), ",") {
		id, err := strconv.ParseInt(part, 10, 64)
		if err != nil || id < 1 || len(ids) >= 100 {
			writeError(w, 400, "invalid_ids", "expected 1 to 100 message IDs")
			return
		}
		ids = append(ids, id)
	}
	items, err := s.store.MessageReactions(r.Context(), userIDFrom(r.Context()), conv.ID, ids)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items, "palette": messagePalette})
}

func (s *Server) handleSetMessageReaction(w http.ResponseWriter, r *http.Request) {
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	mid, ok := pathID(w, r, "mid")
	if !ok {
		return
	}
	var req struct {
		Emoji string `json:"emoji"`
	}
	if r.Method == http.MethodPut {
		if !decodeJSON(w, r, &req) {
			return
		}
		if !slices.Contains(messagePalette, req.Emoji) {
			writeError(w, 400, "invalid_reaction", "unsupported reaction")
			return
		}
	}
	err := s.store.SetMessageReaction(r.Context(), userIDFrom(r.Context()), conv.ID, mid, req.Emoji)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "message not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	for _, uid := range conv.Members {
		s.hub.Publish(uid, "message_reaction", map[string]int64{"conversation_id": conv.ID, "message_id": mid})
	}
	w.WriteHeader(http.StatusNoContent)
}
