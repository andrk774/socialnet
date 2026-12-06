-- Additive migration; existing accounts and sessions retain their identifiers.
CREATE TABLE identity_links (
 local_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 provider_id TEXT NOT NULL,
 issuer TEXT NOT NULL,
 subject TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY (issuer, subject)
);
CREATE INDEX identity_links_user ON identity_links(local_user_id);
CREATE TABLE oidc_sessions (
 session_id UUID PRIMARY KEY,
 provider_id TEXT NOT NULL,
 issuer TEXT NOT NULL,
 subject TEXT NOT NULL,
 idp_sid TEXT NOT NULL DEFAULT ''
);
CREATE TABLE oidc_transactions (
 state_hash BYTEA PRIMARY KEY,
 browser_hash BYTEA NOT NULL,
 provider_id TEXT NOT NULL,
 nonce TEXT NOT NULL,
 verifier TEXT NOT NULL,
 link_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
 link_session_id UUID,
 expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX oidc_sessions_logout ON oidc_sessions(issuer, idp_sid);
CREATE TABLE oidc_logout_replays (issuer TEXT NOT NULL,jti TEXT NOT NULL,expires_at TIMESTAMPTZ NOT NULL,PRIMARY KEY(issuer,jti));
