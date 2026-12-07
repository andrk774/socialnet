package store

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"time"
)

var ErrDraftConflict = errors.New("draft changed on another device")

type PostDraft struct {
	Data      json.RawMessage `json:"data"`
	Revision  int64           `json:"revision"`
	UpdatedAt *time.Time      `json:"updated_at,omitempty"`
}

func (s *Store) PostDraft(ctx context.Context, user int64, scope string) (PostDraft, error) {
	d := PostDraft{Data: json.RawMessage(`{}`)}
	err := s.pool.QueryRow(ctx, `SELECT data,revision,updated_at FROM post_drafts WHERE user_id=$1 AND scope=$2`, user, scope).Scan(&d.Data, &d.Revision, &d.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, nil
	}
	return d, err
}

func (s *Store) SavePostDraft(ctx context.Context, user int64, scope string, d PostDraft) (PostDraft, error) {
	var out PostDraft
	err := s.pool.QueryRow(ctx, `INSERT INTO post_drafts(user_id,scope,data)
 SELECT $1,$2,$3::jsonb WHERE $4::bigint=0 OR EXISTS(SELECT 1 FROM post_drafts WHERE user_id=$1 AND scope=$2)
 ON CONFLICT(user_id,scope) DO UPDATE SET data=excluded.data,revision=post_drafts.revision+1,updated_at=now()
 WHERE post_drafts.revision=$4
 RETURNING data,revision,updated_at`, user, scope, d.Data, d.Revision).Scan(&out.Data, &out.Revision, &out.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, ErrDraftConflict
	}
	return out, err
}
