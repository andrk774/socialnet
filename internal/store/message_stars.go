package store

import "context"

func (s *Store) MessageStars(ctx context.Context, user, conversation int64) ([]int64, error) {
	rows, err := s.pool.Query(ctx, `SELECT ms.message_id FROM message_stars ms
		JOIN messages m ON m.id=ms.message_id AND m.conversation_id=ms.conversation_id
		JOIN conversation_state cs ON cs.conversation_id=ms.conversation_id AND cs.user_id=ms.user_id
		WHERE ms.user_id=$1 AND ms.conversation_id=$2 AND m.deleted_at IS NULL
		ORDER BY ms.message_id`, user, conversation)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []int64{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (s *Store) SetMessageStar(ctx context.Context, user, conversation, message int64, important bool) error {
	if !important {
		_, err := s.pool.Exec(ctx, `DELETE FROM message_stars WHERE user_id=$1 AND conversation_id=$2 AND message_id=$3`, user, conversation, message)
		return err
	}
	var eligible bool
	err := s.pool.QueryRow(ctx, `WITH eligible AS (
		SELECT m.id,m.conversation_id FROM messages m
		JOIN conversation_state cs ON cs.conversation_id=m.conversation_id AND cs.user_id=$1
		WHERE m.conversation_id=$2 AND m.id=$3 AND m.kind='text' AND m.deleted_at IS NULL
		FOR SHARE OF m,cs
	), saved AS (
		INSERT INTO message_stars(user_id,conversation_id,message_id)
		SELECT $1,conversation_id,id FROM eligible ON CONFLICT DO NOTHING
	) SELECT EXISTS(SELECT 1 FROM eligible)`, user, conversation, message).Scan(&eligible)
	if err != nil {
		return err
	}
	if !eligible {
		return ErrNotFound
	}
	return nil
}
