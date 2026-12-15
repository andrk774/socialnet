package httpapi

import (
	"net/http"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleEditMessage(w http.ResponseWriter, r *http.Request) {
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	mid, ok := pathID(w, r, "mid")
	if !ok {
		return
	}
	body := "Сообщение удалено"
	deleting := r.Method == http.MethodDelete
	restoring := r.Method == http.MethodPost
	if !deleting && (restoring || conv.Channel) && !s.canDeliverToChat(w, r, conv, userIDFrom(r.Context())) {
		return
	}
	if !deleting && !restoring {
		var req struct {
			Body string `json:"body"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		body = strings.TrimSpace(req.Body)
		if utf8.RuneCountInString(body) < 1 || utf8.RuneCountInString(body) > 4000 {
			writeError(w, 422, "validation_failed", "body must be 1-4000 characters")
			return
		}
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }() // Cleanup also runs after Commit, when the transaction is already closed.
	ctx, uid := r.Context(), userIDFrom(r.Context())
	const cols = "(message_id,position,kind,media_id,track_id,voice_id,document_id)"
	const selected = " SELECT message_id,position,kind,media_id,track_id,voice_id,document_id FROM "
	var queries []string
	switch {
	case deleting:
		queries = []string{
			`INSERT INTO message_trash(message_id,owner_id,body,ciphertext,nonce)
 SELECT id,sender_id,body,ciphertext,nonce FROM messages WHERE id=$1 AND conversation_id=$2 AND sender_id=$3 AND kind='text' AND deleted_at IS NULL FOR UPDATE`,
			"INSERT INTO message_trash_files" + cols + selected + "message_attachments WHERE message_id=$1",
			"DELETE FROM message_attachments WHERE message_id=$1",
			`UPDATE messages SET body='Сообщение удалено',ciphertext=NULL,nonce=NULL,edited_at=now(),deleted_at=now() WHERE id=$1`}
	case restoring:
		queries = []string{
			`UPDATE messages m SET body=t.body,ciphertext=t.ciphertext,nonce=t.nonce,deleted_at=NULL,edited_at=now()
 FROM message_trash t WHERE m.id=$1 AND m.conversation_id=$2 AND m.sender_id=$3 AND m.deleted_at IS NOT NULL
 AND t.message_id=m.id AND t.owner_id=$3 AND t.expires_at>now() AND EXISTS (SELECT 1 FROM conversation_state WHERE conversation_id=$2 AND user_id=$3)`,
			"INSERT INTO message_attachments" + cols + selected + "message_trash_files WHERE message_id=$1",
			"DELETE FROM message_trash WHERE message_id=$1"}
	default:
		queries = []string{`UPDATE messages SET body=$4,edited_at=now() WHERE id=$1 AND conversation_id=$2 AND sender_id=$3 AND kind='text' AND ciphertext IS NULL AND deleted_at IS NULL`}
	}
	for i, q := range queries {
		args := []any{mid}
		if i == 0 {
			args = append(args, conv.ID, uid)
			if !deleting && !restoring {
				args = append(args, body)
			}
		}
		tag, e := tx.Exec(ctx, q, args...)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if i == 0 && tag.RowsAffected() != 1 {
			writeError(w, 404, "not_found", "editable message not found")
			return
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		s.internalError(w, r, err)
		return
	}
	msg, err := s.store.MessageByID(r.Context(), mid)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	for _, uid := range conv.Members {
		s.hub.Publish(uid, "message_updated", msg)
	}
	writeJSON(w, 200, msg)
}
