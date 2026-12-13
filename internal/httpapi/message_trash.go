package httpapi

import (
	"net/http"
	"time"
)

type trashedMessage struct {
	ID        int64     `json:"id"`
	Body      string    `json:"body"`
	Encrypted bool      `json:"encrypted"`
	Files     int       `json:"files"`
	Expires   time.Time `json:"expires_at"`
}

func (s *Server) handleMessageTrash(w http.ResponseWriter, r *http.Request) {
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	pg := pageParams(r)
	if pg.Before <= 0 {
		pg.Before = 1<<63 - 1
	}
	rows, err := s.store.Pool().Query(r.Context(), `SELECT t.message_id,t.body,t.ciphertext IS NOT NULL,
 (SELECT count(*) FROM message_trash_files f WHERE f.message_id=t.message_id),t.expires_at
 FROM message_trash t JOIN messages m ON m.id=t.message_id
 WHERE t.owner_id=$1 AND m.sender_id=$1 AND m.conversation_id=$2 AND m.deleted_at IS NOT NULL
 AND t.expires_at>now() AND t.message_id<$3 ORDER BY t.message_id DESC LIMIT $4`, userIDFrom(r.Context()), conv.ID, pg.Before, pg.Limit+1)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	items := []trashedMessage{}
	for rows.Next() {
		var x trashedMessage
		if err := rows.Scan(&x.ID, &x.Body, &x.Encrypted, &x.Files, &x.Expires); err != nil {
			s.internalError(w, r, err)
			return
		}
		items = append(items, x)
	}
	if err := rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	more := len(items) > pg.Limit
	if more {
		items = items[:pg.Limit]
	}
	writeJSON(w, 200, map[string]any{"items": items, "more": more})
}
