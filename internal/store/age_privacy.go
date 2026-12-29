package store

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// KnownMinorSQL is a protective gate, never proof that someone is an adult.
// Alias u must be a users row. Neither date is returned to the viewer. A
// conflicting public date cannot override a more restrictive account date.
const KnownMinorSQL = `(COALESCE(u.birthday > (now() AT TIME ZONE 'UTC')::date - interval '18 years', false)
	OR EXISTS (
		SELECT 1 FROM user_profile_sections bp WHERE bp.user_id=u.id AND bp.section='profile'
		AND CASE WHEN bp.fields->>'birth_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
			AND pg_input_is_valid(bp.fields->>'birth_date','date')
			THEN (bp.fields->>'birth_date')::date > (now() AT TIME ZONE 'UTC')::date - interval '18 years'
			ELSE false END))`

const ageQuery = `SELECT ` + KnownMinorSQL + ` FROM users u WHERE u.id=$1`

func (s *Store) KnownMinor(ctx context.Context, id int64) (bool, error) {
	var restricted bool
	err := s.pool.QueryRow(ctx, ageQuery, id).Scan(&restricted)
	return restricted, err
}

// The caller locks the account first, just like UpdatePrivacy. Tightening never
// changes only_me or nobody, and reaching age 18 never auto-publishes a profile.
func restrictKnownMinor(ctx context.Context, tx pgx.Tx, id int64) error {
	_, err := tx.Exec(ctx, `UPDATE users u SET
		profile_visibility=CASE WHEN profile_visibility='everyone' THEN 'friends' ELSE profile_visibility END,
		friends_visibility=CASE WHEN friends_visibility='everyone' THEN 'friends' ELSE friends_visibility END,
		online_visibility=CASE WHEN online_visibility='everyone' THEN 'friends' ELSE online_visibility END,
		message_privacy=CASE WHEN message_privacy='everyone' THEN 'friends' ELSE message_privacy END,
		searchable=false, updated_at=now()
		WHERE u.id=$1 AND `+KnownMinorSQL, id)
	return err
}

func (s *Store) SaveProfileSection(ctx context.Context, id int64, section string, fields, items []byte, visibility string, revision int64) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if section == "profile" {
			if err := tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE`, id).Scan(&id); err != nil {
				return err
			}
		}
		tag, err := tx.Exec(ctx, `INSERT INTO user_profile_sections(user_id,section,fields,items,visibility)
			SELECT $1,$2,$3,$4,$5 WHERE $6::bigint=0 OR EXISTS(SELECT 1 FROM user_profile_sections WHERE user_id=$1 AND section=$2)
			ON CONFLICT(user_id,section) DO UPDATE SET fields=$3,items=$4,visibility=$5,revision=user_profile_sections.revision+1
			WHERE user_profile_sections.revision=$6`, id, section, fields, items, visibility, revision)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrConflict
		}
		if section == "profile" {
			return restrictKnownMinor(ctx, tx, id)
		}
		return nil
	})
}
