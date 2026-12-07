package store

import (
	"context"
	"strings"
)

func (s *Store) SearchMessages(ctx context.Context, user, conversation, before int64, query string, limit int) ([]Message, error) {
	pattern := "%" + strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(strings.ToLower(query)) + "%"
	return s.queryMessages(ctx, messageSelect+` WHERE m.deleted_at IS NULL AND m.ciphertext IS NULL
 AND EXISTS(SELECT 1 FROM conversation_state st WHERE st.conversation_id=m.conversation_id AND st.user_id=$1)
 AND ($2::bigint=0 OR m.conversation_id=$2) AND m.id<$3 AND lower(m.body) LIKE $4
 ORDER BY m.id DESC LIMIT $5`, user, conversation, before, pattern, limit)
}

func (s *Store) MessagesAround(ctx context.Context, conversation, anchor int64) ([]Message, error) {
	message, err := s.MessageByID(ctx, anchor)
	if err != nil {
		return nil, err
	}
	if message.ConversationID != conversation || message.DeletedAt != nil {
		return nil, ErrNotFound
	}
	return s.queryMessages(ctx, messageSelect+` WHERE m.id IN (
 (SELECT id FROM messages WHERE conversation_id=$1 AND id<=$2 ORDER BY id DESC LIMIT 26)
 UNION ALL (SELECT id FROM messages WHERE conversation_id=$1 AND id>$2 ORDER BY id ASC LIMIT 24)) ORDER BY m.id DESC`, conversation, anchor)
}
