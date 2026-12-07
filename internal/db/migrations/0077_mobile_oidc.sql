CREATE TABLE mobile_oidc_flows (
 state_hash BYTEA PRIMARY KEY,
 challenge TEXT NOT NULL,
 client_state TEXT NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE TABLE mobile_login_codes (
 code_hash BYTEA PRIMARY KEY,
 challenge TEXT NOT NULL,
 sealed_refresh BYTEA NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '2 minutes'
);
