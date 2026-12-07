package store

import (
	"context"
	"errors"
)

func (s *Store) SaveOIDCLinkTransaction(ctx context.Context, state, browser []byte, provider, nonce, verifier string, user int64, sid string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO oidc_transactions(state_hash,browser_hash,provider_id,nonce,verifier,expires_at,link_user_id,link_session_id) VALUES($1,$2,$3,$4,$5,now()+interval '5 minutes',$6,$7::uuid)`, state, browser, provider, nonce, verifier, user, sid)
	return err
}
func (s *Store) LinkOIDCIdentity(ctx context.Context, user int64, sid, provider, issuer, subject string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	// Same lock as first federated login prevents creation/link races.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, issuer+"|"+subject); err != nil {
		return err
	}
	var active bool
	if err = tx.QueryRow(ctx, `SELECT true FROM refresh_tokens WHERE user_id=$1 AND session_id=$2::uuid AND revoked_at IS NULL AND expires_at>now() LIMIT 1 FOR UPDATE`, user, sid).Scan(&active); err != nil {
		return err
	}
	if !active {
		return errors.New("session inactive")
	}
	result, err := tx.Exec(ctx, `INSERT INTO identity_links(local_user_id,provider_id,issuer,subject) VALUES($1,$2,$3,$4) ON CONFLICT (issuer,subject) DO UPDATE SET provider_id=identity_links.provider_id WHERE identity_links.local_user_id=EXCLUDED.local_user_id`, user, provider, issuer, subject)
	if err != nil {
		return err
	}
	if result.RowsAffected() != 1 {
		return errors.New("identity already linked")
	}
	return tx.Commit(ctx)
}
