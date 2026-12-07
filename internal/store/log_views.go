package store

import (
	"context"
	"github.com/jackc/pgx/v5"
)

func (s *Store) VisibleAuditLog(ctx context.Context, viewerID, actor, before int64, limit int, archive bool) ([]AuditEntry, error) {
	if before <= 0 {
		before = 1<<63 - 1
	}
	rows, err := s.pool.Query(ctx, `SELECT `+auditCols+` FROM audit_log
 WHERE id < $1 AND ($2 = 0 OR actor_id = $2)
 AND ($5 OR id > COALESCE((SELECT audit_log_cleared_before FROM users WHERE id=$4),0))
 ORDER BY id DESC LIMIT $3`, before, actor, limit, viewerID, archive)
	if err != nil {
		return nil, err
	}
	return scanAudit(rows)
}

func (s *Store) ClearAuditView(ctx context.Context, viewerID int64) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(7324002)`); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE users SET audit_log_cleared_before=GREATEST(audit_log_cleared_before,COALESCE((SELECT max(id) FROM audit_log),0)) WHERE id=$1`, viewerID)
		return err
	})
}

type AdminSecurityEvent struct {
	SecurityEvent
	UserID int64 `json:"user_id"`
}

func (s *Store) AllSecurityEvents(ctx context.Context, before int64, limit int) ([]AdminSecurityEvent, error) {
	rows, err := s.pool.Query(ctx, `SELECT id,user_id,type,ip,user_agent,created_at FROM security_events WHERE cleared_at IS NULL AND id<$1 ORDER BY id DESC LIMIT $2`, before, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminSecurityEvent{}
	for rows.Next() {
		var e AdminSecurityEvent
		if err := rows.Scan(&e.ID, &e.UserID, &e.Type, &e.IP, &e.UserAgent, &e.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}
