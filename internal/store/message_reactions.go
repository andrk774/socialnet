package store

import "context"

type MessageReaction struct {
	MessageID int64  `json:"message_id"`
	UserID    int64  `json:"user_id"`
	Name      string `json:"name"`
	Emoji     string `json:"emoji"`
}

func (s *Store) MessageReactions(ctx context.Context, viewer, cid int64, ids []int64) ([]MessageReaction, error) {
	rows, err := s.pool.Query(ctx, `SELECT r.message_id,r.user_id,concat_ws(' ',u.first_name,u.last_name),r.emoji
 FROM message_reactions r JOIN messages m ON m.id=r.message_id AND m.conversation_id=r.conversation_id
 JOIN users u ON u.id=r.user_id
 JOIN conversation_state cs ON cs.conversation_id=r.conversation_id AND cs.user_id=$1
 WHERE r.conversation_id=$2 AND r.message_id=ANY($3) AND m.deleted_at IS NULL
 ORDER BY r.message_id,r.user_id`, viewer, cid, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []MessageReaction{}
	for rows.Next() {
		var item MessageReaction
		if err := rows.Scan(&item.MessageID, &item.UserID, &item.Name, &item.Emoji); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) SetMessageReaction(ctx context.Context, user, cid, mid int64, emoji string) error {
	const eligible = `WITH target AS (SELECT m.id FROM messages m
 JOIN conversation_state cs ON cs.conversation_id=m.conversation_id AND cs.user_id=$1
 WHERE m.conversation_id=$2 AND m.id=$3 AND m.kind='text' AND m.deleted_at IS NULL FOR SHARE OF m,cs), changed AS (`
	const result = `) SELECT EXISTS(SELECT 1 FROM target)`
	var found bool
	var err error
	if emoji == "" {
		err = s.pool.QueryRow(ctx, eligible+`DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM target) AND user_id=$1`+result, user, cid, mid).Scan(&found)
	} else {
		err = s.pool.QueryRow(ctx, eligible+`INSERT INTO message_reactions(conversation_id,message_id,user_id,emoji)
 SELECT $2,id,$1,$4 FROM target ON CONFLICT(message_id,user_id) DO UPDATE SET emoji=excluded.emoji`+result, user, cid, mid, emoji).Scan(&found)
	}
	if err != nil {
		return err
	}
	if !found {
		return ErrNotFound
	}
	return nil
}
