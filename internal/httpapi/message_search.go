package httpapi

import (
	"context"
	"errors"
	"net/http"
	"socialnet/internal/store"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type messageSearchResult struct {
	store.Message
	ConversationTitle string `json:"conversation_title"`
}

func (s *Server) handleMessageSearch(w http.ResponseWriter, r *http.Request) {
	s.searchMessages(w, r, false)
}

func (s *Server) handleImportantMessages(w http.ResponseWriter, r *http.Request) {
	s.searchMessages(w, r, true)
}

func (s *Server) searchMessages(w http.ResponseWriter, r *http.Request, important bool) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if (!important && utf8.RuneCountInString(query) < 2) || utf8.RuneCountInString(query) > 200 {
		writeError(w, 422, "validation_failed", "Некорректная длина запроса")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	user := userIDFrom(ctx)
	conversation := int64(0)
	if raw := r.URL.Query().Get("conversation_id"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || id <= 0 {
			writeError(w, 422, "validation_failed", "invalid conversation")
			return
		}
		conversation = id
		if _, err := s.store.ConvAccess(ctx, conversation, user); errors.Is(err, store.ErrNotFound) {
			writeError(w, 404, "not_found", "conversation not found")
			return
		} else if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	page := pageParams(r)
	found, err := s.store.SearchMessages(ctx, user, conversation, page.Before, query, page.Limit, important)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	titles := map[int64]string{}
	out := make([]messageSearchResult, 0, len(found))
	for _, message := range found {
		title, ok := titles[message.ConversationID]
		if !ok {
			conv, err := s.store.ConvAccess(ctx, message.ConversationID, user)
			if errors.Is(err, store.ErrNotFound) {
				continue
			}
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			title = conv.Title
			if conv.Kind == "direct" {
				peer, err := s.store.UserByID(ctx, conv.Peer(user))
				if err != nil {
					s.internalError(w, r, err)
					return
				}
				title = strings.TrimSpace(peer.FirstName + " " + peer.LastName)
			}
			if title == "" {
				title = "Беседа"
			}
			titles[message.ConversationID] = title
		}
		out = append(out, messageSearchResult{message, title})
	}
	writeJSON(w, 200, list(out, page.Limit, func(m messageSearchResult) int64 { return m.ID }))
}
