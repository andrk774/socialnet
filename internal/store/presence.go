package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// ---------- онлайн-статус ----------

// TouchLastSeen обновляет «был в сети» не чаще раза в минуту,
// чтобы не писать в базу на каждый запрос.
func (s *Store) TouchLastSeen(ctx context.Context, userID int64) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE users SET last_seen_at = now()
		WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '60 seconds')`, userID)
	return err
}

type PresenceRow struct {
	UserID     int64
	LastSeen   *time.Time
	Visibility string
	Rel        Relationship
}

// PresenceRows: данные для онлайн-статуса нескольких пользователей сразу.
func (s *Store) PresenceRows(ctx context.Context, viewer int64, ids []int64) ([]PresenceRow, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT u.id, u.last_seen_at, u.online_visibility,
			EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = u.id),
			EXISTS (SELECT 1 FROM follows WHERE follower_id = u.id AND followee_id = $1),
			EXISTS (SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = u.id),
			EXISTS (SELECT 1 FROM blocks WHERE blocker_id = u.id AND blocked_id = $1)
		FROM users u WHERE u.id = ANY($2) AND u.banned_at IS NULL`, viewer, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PresenceRow
	for rows.Next() {
		var p PresenceRow
		if err := rows.Scan(&p.UserID, &p.LastSeen, &p.Visibility,
			&p.Rel.IFollow, &p.Rel.FollowsMe, &p.Rel.IBlocked, &p.Rel.BlockedMe); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ---------- настройки уведомлений ----------

type DigestPrefs struct {
	Frequency  string   `json:"frequency"`
	Categories []string `json:"categories"`
}

type NotificationSettings struct {
	Digest      *DigestPrefs `json:"digest,omitempty"`
	MutedTypes  []string     `json:"muted_types"`
	EmailDigest bool         `json:"email_digest"`
	PushEnabled bool         `json:"push_enabled"`
	QuietStart  *int         `json:"quiet_start"` // минуты от полуночи, напр. 1380 = 23:00
	QuietEnd    *int         `json:"quiet_end"`
	Timezone    string       `json:"timezone"`
}

func DefaultNotificationSettings() NotificationSettings {
	return NotificationSettings{Digest: &DigestPrefs{Frequency: "daily", Categories: []string{}}, MutedTypes: []string{}, EmailDigest: true, PushEnabled: true, Timezone: "UTC"}
}

func (s *Store) NotificationSettings(ctx context.Context, userID int64) (NotificationSettings, error) {
	n := DefaultNotificationSettings()
	err := s.pool.QueryRow(ctx, `
		SELECT muted_types, email_digest, push_enabled, quiet_start, quiet_end, timezone, digest_frequency, digest_categories
		FROM notification_settings WHERE user_id = $1`, userID).
		Scan(&n.MutedTypes, &n.EmailDigest, &n.PushEnabled, &n.QuietStart, &n.QuietEnd, &n.Timezone, &n.Digest.Frequency, &n.Digest.Categories)
	if errors.Is(err, pgx.ErrNoRows) {
		return DefaultNotificationSettings(), nil
	}
	return n, err
}

func (s *Store) SaveNotificationSettings(ctx context.Context, userID int64, n NotificationSettings) error {
	// Older clients omit digest. Preserve existing opt-ins on unrelated edits,
	// but never resurrect them after the master switch has been turned off.
	var frequency *string
	var categories []string
	if n.Digest != nil {
		frequency = &n.Digest.Frequency
		categories = n.Digest.Categories
	}
	if !n.EmailDigest {
		categories = []string{}
	}
	_, err := s.pool.Exec(ctx, `
        INSERT INTO notification_settings AS ns
            (user_id, muted_types, email_digest, push_enabled, quiet_start, quiet_end, timezone, digest_frequency, digest_categories)
        VALUES ($1,$2,$3,$4,$5,$6,$7,coalesce($8::text,'daily'),coalesce($9::text[],'{}'))
        ON CONFLICT (user_id) DO UPDATE SET
            muted_types=excluded.muted_types, email_digest=excluded.email_digest,
            push_enabled=excluded.push_enabled, quiet_start=excluded.quiet_start,
            quiet_end=excluded.quiet_end, timezone=excluded.timezone,
            digest_frequency=coalesce($8,ns.digest_frequency),
            digest_categories=coalesce($9,ns.digest_categories),
            digest_checked_at=CASE WHEN ns.digest_categories=coalesce($9,ns.digest_categories)
                THEN ns.digest_checked_at END,
            digest_key=CASE WHEN ns.email_digest=excluded.email_digest THEN ns.digest_key ELSE gen_random_uuid() END`,
		userID, n.MutedTypes, n.EmailDigest, n.PushEnabled, n.QuietStart, n.QuietEnd, n.Timezone, frequency, categories)
	return err
}

// ---------- подписки Web Push ----------

type PushSub struct {
	ID       int64
	Endpoint string
	P256dh   []byte
	Auth     []byte
}

// SavePushSub: чужую подписку (тот же endpoint у другого пользователя)
// перехватить нельзя — вернёт ErrConflict. Не больше 10 устройств.
func (s *Store) SavePushSub(ctx context.Context, userID int64, endpoint string, p256dh, auth []byte) error {
	var n int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM push_subscriptions WHERE user_id = $1`, userID).Scan(&n); err != nil {
		return err
	}
	tag, err := s.pool.Exec(ctx, `
		INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
		ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth
		WHERE push_subscriptions.user_id = EXCLUDED.user_id`, userID, endpoint, p256dh, auth)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrConflict
	}
	if n >= 10 { // удаляем самую старую
		_, err = s.pool.Exec(ctx, `
			DELETE FROM push_subscriptions WHERE id IN (
				SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY id LIMIT $2)`, userID, n-9)
	}
	return err
}

func (s *Store) DeletePushSub(ctx context.Context, userID int64, endpoint string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2`, userID, endpoint)
	return err
}

func (s *Store) DeletePushSubByID(ctx context.Context, id int64) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM push_subscriptions WHERE id = $1`, id)
	return err
}

func (s *Store) PushSubs(ctx context.Context, userID int64) ([]PushSub, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PushSub
	for rows.Next() {
		var p PushSub
		if err := rows.Scan(&p.ID, &p.Endpoint, &p.P256dh, &p.Auth); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
