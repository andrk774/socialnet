package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

type DigestCandidate struct {
	UserID int64
	Email  string
	Unread int
	DigestPrefs
	Since time.Time
}

// Recheck eligibility when claiming. An address change, a ban or an unsubscribe
// can race the queries assembling a personalized edition.
const digestEligible = `
 u.email_verified_at IS NOT NULL AND u.banned_at IS NULL AND u.deleted_at IS NULL
 AND u.system_identity IS NULL AND u.bot_community_id IS NULL
 AND COALESCE(ns.email_digest,true)
 AND (u.last_digest_at IS NULL OR u.last_digest_at < now() -
   CASE WHEN ns.digest_frequency='weekly' THEN interval '168 hours' ELSE interval '24 hours' END)`

const missedNotifications = `
 (u.last_seen_at IS NULL OR u.last_seen_at < now()-interval '1 hour')
 AND EXISTS (SELECT 1 FROM notifications n WHERE n.user_id=u.id
     AND n.read_at IS NULL AND n.created_at < now()-interval '1 hour')`

func (s *Store) DigestCandidates(ctx context.Context, limit int) ([]DigestCandidate, error) {
	rows, err := s.pool.Query(ctx, `
 SELECT u.id,u.email,
    CASE WHEN `+missedNotifications+` THEN
        (SELECT count(*) FROM notifications n WHERE n.user_id=u.id AND n.read_at IS NULL)
    ELSE 0 END,
    coalesce(ns.digest_frequency,'daily'),coalesce(ns.digest_categories,'{}'),
    greatest(u.last_digest_at,now() -
        CASE WHEN ns.digest_frequency='weekly' THEN interval '168 hours' ELSE interval '24 hours' END)
 FROM users u LEFT JOIN notification_settings ns ON ns.user_id=u.id
 WHERE `+digestEligible+` AND (
   (cardinality(ns.digest_categories)>0 AND
      (ns.digest_checked_at IS NULL OR ns.digest_checked_at < now()-interval '6 hours'))
   OR (`+missedNotifications+`))
 ORDER BY ns.digest_checked_at NULLS FIRST,u.id LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []DigestCandidate{}
	for rows.Next() {
		var c DigestCandidate
		if err := rows.Scan(&c.UserID, &c.Email, &c.Unread, &c.Frequency, &c.Categories, &c.Since); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// Unsubscribing does not require an account session. Re-enabling the digest
// rotates this opaque, single-purpose key so old emails cannot undo it.
func (s *Store) UnsubscribeDigest(ctx context.Context, key string) error {
	_, err := s.pool.Exec(ctx, `UPDATE notification_settings SET email_digest=false,digest_categories='{}'
 WHERE digest_key=$1::uuid AND email_digest`, key)
	return err
}

// An empty edition only advances the discovery check, never the delivery clock.
func (s *Store) ClaimDigest(ctx context.Context, c DigestCandidate, empty bool) (string, error) {
	var key string
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO notification_settings(user_id) SELECT id FROM users WHERE id=$1 ON CONFLICT DO NOTHING`, c.UserID); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `
    SELECT ns.digest_key::text FROM users u JOIN notification_settings ns ON ns.user_id=u.id
    WHERE u.id=$1 AND u.email=$2 AND ns.digest_frequency=$3 AND ns.digest_categories=$4
    AND `+digestEligible+` FOR UPDATE OF u,ns`, c.UserID, c.Email, c.Frequency, c.Categories).Scan(&key)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE notification_settings SET digest_checked_at=now() WHERE user_id=$1`, c.UserID); err != nil {
			return err
		}
		if !empty {
			_, err = tx.Exec(ctx, `UPDATE users SET last_digest_at=now() WHERE id=$1`, c.UserID)
		}
		return err
	})
	return key, err
}
