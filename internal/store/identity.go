package store

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"github.com/jackc/pgx/v5"
)

func (s *Store) MarkOIDCSession(ctx context.Context, sid, provider, issuer, subject, idpSID string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO oidc_sessions(session_id,provider_id,issuer,subject,idp_sid) VALUES($1::uuid,$2,$3,$4,$5)`, sid, provider, issuer, subject, idpSID)
	return err
}
func (s *Store) MangoSession(ctx context.Context, sid string) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM oidc_sessions WHERE session_id=$1::uuid AND provider_id='mango')`, sid).Scan(&ok)
	return ok, err
}

func (s *Store) SaveOIDCTransaction(ctx context.Context, state, browser []byte, provider, nonce, verifier string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO oidc_transactions(state_hash,browser_hash,provider_id,nonce,verifier,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '5 minutes')`, state, browser, provider, nonce, verifier)
	return err
}
func (s *Store) ConsumeOIDCTransaction(ctx context.Context, state, browser []byte, provider string) (nonce, verifier string, linkUser int64, linkSession string, err error) {
	err = s.pool.QueryRow(ctx, `DELETE FROM oidc_transactions WHERE state_hash=$1 AND browser_hash=$2 AND provider_id=$3 AND expires_at>now() RETURNING nonce,verifier,COALESCE(link_user_id,0),COALESCE(link_session_id::text,'')`, state, browser, provider).Scan(&nonce, &verifier, &linkUser, &linkSession)
	return
}

// OIDCUser deliberately never resolves existing accounts by email or display name.
// New federated accounts have a reserved synthetic address and unusable password.
func (s *Store) OIDCUser(ctx context.Context, provider, issuer, subject string) (*User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	digest := sha256.Sum256([]byte(issuer + "\x00" + subject))
	suffix := hex.EncodeToString(digest[:])
	// Serialize first logins for this exact identity, including across replicas.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, issuer+"|"+subject); err != nil {
		return nil, err
	}
	var id int64
	err = tx.QueryRow(ctx, `SELECT local_user_id FROM identity_links WHERE issuer=$1 AND subject=$2`, issuer, subject).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO users(email,username,password_hash,first_name) VALUES($1,$2,'!oidc-only','Mango') RETURNING id`, suffix+"@identity.invalid", "id_"+suffix[:29]).Scan(&id)
		if err != nil {
			return nil, err
		}
		_, err = tx.Exec(ctx, `INSERT INTO identity_links(local_user_id,provider_id,issuer,subject) VALUES($1,$2,$3,$4)`, id, provider, issuer, subject)
	}
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.UserByID(ctx, id)
}
