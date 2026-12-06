package store

import (
	"context"
	"errors"
)

// ApplyOIDCLogout records replay protection and revokes matching local sessions atomically.
// A supplied IdP sid narrows the operation; a supplied sub must also match.
func (s *Store) ApplyOIDCLogout(ctx context.Context, issuer, jti, sid, sub string) error {
	if issuer == "" || jti == "" || (sid == "" && sub == "") {
		return errors.New("invalid logout selector")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err = tx.Exec(ctx, `DELETE FROM oidc_logout_replays WHERE expires_at < now()`); err != nil {
		return err
	}
	result, err := tx.Exec(ctx, `INSERT INTO oidc_logout_replays(issuer,jti,expires_at) VALUES($1,$2,now()+interval '10 minutes') ON CONFLICT DO NOTHING`, issuer, jti)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return nil
	}
	_, err = tx.Exec(ctx, `UPDATE refresh_tokens r SET revoked_at=COALESCE(r.revoked_at,now()) FROM oidc_sessions o WHERE r.session_id=o.session_id AND o.issuer=$1 AND ($2='' OR o.idp_sid=$2) AND ($3='' OR o.subject=$3)`, issuer, sid, sub)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (s *Store) OIDCSessionProvider(ctx context.Context, sid string) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx, `SELECT provider_id FROM oidc_sessions WHERE session_id=$1::uuid`, sid).Scan(&id)
	return id, err
}
