package store

import (
	"context"
	"strings"
)

func (s *Store) SearchMessages(ctx context.Context, user, conversation, before int64, query string, limit int, important bool) ([]Message, error) {
	pattern := "%" + strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(strings.ToLower(query)) + "%"
	return s.queryMessages(ctx, messageSelect+` WHERE m.deleted_at IS NULL AND (m.ciphertext IS NULL OR ($6 AND $4='%%'))
 AND (NOT $6 OR EXISTS(SELECT 1 FROM message_stars ms WHERE ms.message_id=m.id AND ms.user_id=$1))
 AND EXISTS(SELECT 1 FROM conversation_state st WHERE st.conversation_id=m.conversation_id AND st.user_id=$1)
 AND ($2::bigint=0 OR m.conversation_id=$2) AND m.id<$3 AND ($4='%%' OR translate(lower(m.body),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ','абвгдеёжзийклмнопрстуфхцчшщъыьэюя') LIKE $4)
 ORDER BY m.id DESC LIMIT $5`, user, conversation, before, pattern, limit, important)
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
