package store

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"
)

// Recheck the same friendship, blocks, presence and freshness policy on each
// read and mutation as for the actual stream. No queue or voter IDs leave SQL.
func (s *Store) ListenVotes(ctx context.Context, me, owner int64) (json.RawMessage, error) {
	access := listenVisible + " AND u.id=$2"
	if owner == me {
		access = ` FROM music_listen l
            JOIN tracks t ON t.id=l.ids[l.selected+1] AND t.removed_at IS NULL
            WHERE l.user_id=$2 AND l.sharing AND ` + listenFresh
	}
	var out json.RawMessage
	err := s.pool.QueryRow(ctx, `WITH live AS (
        SELECT l.poll, l.poll_round, t.id `+access+` AND l.poll IS NOT NULL
    )
    SELECT json_build_object('round',live.poll_round,'track_id',live.id,'options',
      (SELECT coalesce(json_agg(o ORDER BY o.votes DESC, array_position(live.poll,o.id)), '[]'::json)
       FROM (
        SELECT t.id, t.artist, t.title,count(v.voter_id) AS votes,
            coalesce(bool_or(v.voter_id=$1),false) AS mine
        FROM tracks t
        LEFT JOIN music_votes v ON v.owner_id=$2 AND v.round_id=live.poll_round AND v.track_id=t.id
         AND EXISTS(SELECT 1 FROM follows WHERE follower_id=$2 AND followee_id=v.voter_id)
         AND EXISTS(SELECT 1 FROM follows WHERE follower_id=v.voter_id AND followee_id=$2)
         AND NOT EXISTS(SELECT 1 FROM blocks WHERE blocker_id=v.voter_id AND blocked_id=$2 OR blocker_id=$2 AND blocked_id=v.voter_id)
        WHERE t.id=ANY(live.poll) AND t.removed_at IS NULL GROUP BY t.id
       ) o)
    ) FROM live`, me, owner).Scan(&out)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return out, err
}

func (s *Store) VoteMusic(ctx context.Context, me, owner int64, round, track string) error {
	// Serialize with track changes. A late vote cannot land in the next poll.
	tag, err := s.pool.Exec(ctx, `WITH live AS (
        SELECT l.user_id,l.poll_round `+listenVisible+`
         AND u.id=$2 AND l.poll_round=$3::uuid AND $4::uuid=ANY(l.poll)
         AND EXISTS(SELECT 1 FROM tracks WHERE id=$4::uuid AND removed_at IS NULL)
         FOR UPDATE OF l
    )
    INSERT INTO music_votes(owner_id,voter_id,round_id,track_id)
    SELECT user_id,$1,poll_round,$4::uuid FROM live
    ON CONFLICT(owner_id,voter_id) DO UPDATE SET round_id=excluded.round_id,track_id=excluded.track_id`,
		me, owner, round, track)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}
