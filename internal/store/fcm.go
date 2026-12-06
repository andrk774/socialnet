package store

import "context"

type FCMDevice struct{ Token, Binding string }

func (s *Store) SaveFCMDevice(ctx context.Context, user int64, token, binding string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialize the per-user device limit.
	if _, err = tx.Exec(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, user); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `INSERT INTO fcm_devices(token,user_id,binding) VALUES($1,$2,$3)
 ON CONFLICT(token) DO UPDATE SET binding=EXCLUDED.binding,updated_at=now()
 WHERE fcm_devices.user_id=EXCLUDED.user_id`, token, user, binding)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrConflict
	}
	_, err = tx.Exec(ctx, `DELETE FROM fcm_devices WHERE token IN (SELECT token FROM fcm_devices WHERE user_id=$1 ORDER BY updated_at DESC,token OFFSET 10)`, user)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (s *Store) DeleteFCMDevice(ctx context.Context, user int64, token, binding string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM fcm_devices WHERE user_id=$1 AND token=$2 AND binding=$3`, user, token, binding)
	return err
}
func (s *Store) FCMDevices(ctx context.Context, user int64) ([]FCMDevice, error) {
	rows, err := s.pool.Query(ctx, `SELECT token,binding FROM fcm_devices WHERE user_id=$1 AND updated_at>now()-interval '60 days'`, user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []FCMDevice
	for rows.Next() {
		var d FCMDevice
		if err = rows.Scan(&d.Token, &d.Binding); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}
