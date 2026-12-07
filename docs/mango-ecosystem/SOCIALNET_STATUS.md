# SocialNet Mango ID integration audit and acceptance

Status: PARTIAL_IMPLEMENTATION / NOT_PRODUCTION_READY (2026-11-29).
Existing dirty working tree preserved. No commit, push, deployment or working database mutation.

## Audit
Go/chi API: internal/httpapi; Preact/TypeScript: web/ts/app; PostgreSQL/pgx: internal/store and internal/db/migrations. Local numeric user IDs own business records. Existing local auth uses passwords, MFA, access JWTs and rotating refresh sessions. Auth middleware verifies current DB session, ban and role. Existing OAuth server was not an OIDC client. No AGENTS.md found.

## Implemented
- AUTH_MODE standalone (default), hybrid, ecosystem; contradictory configuration rejected. Custom OIDC remains independent in standalone; ecosystem accepts Mango only.
- MANGO_ID_ENABLED / CUSTOM_OIDC_ENABLED plus corresponding _ISSUER, _CLIENT_ID, _CLIENT_SECRET. Exact HTTPS issuer; scopes currently openid profile email. Discovery is lazy, so local startup does not depend on IdP availability.
- Authorization Code + PKCE S256, random state/nonce, single-use hashed state/browser DB transactions, five-minute HttpOnly SameSite=Lax browser cookie. coreos/go-oidc signature/issuer/audience/expiry validation plus nonce/azp/nbf checks. HTTPS-only SSRF-safe outbound client.
- identity_links uses exact issuer+subject, never email/name. First login creates a separate local user with synthetic identity.invalid address and unusable password. External roles are not imported; local IDs/data are retained.
- OIDC session provenance survives refresh. Ecosystem rejects local login/register/reset/MFA/QR/token paths and local/API-token sessions. Web login uses enabled providers and yellow Mango ID button.
- Signed backchannel logout validates JWKS signature, issuer, audience, events, absent nonce, iat/nbf/optional exp, jti and sid/sub. Transactional replay protection and targeted revocation; no unbounded selector allowed.
- RP logout revokes local session and returns HTTPS end_session_endpoint with client_id and fixed post_logout_redirect_uri. No id_token_hint is stored: provider may ask for confirmation.
- WS tickets bind SID; active WebSockets check DB session every second and close on revocation or DB error. Cross-replica revocation uses shared DB, not local memory.
- Secure refresh cookie __Host-social_session: Path=/, Secure, HttpOnly, SameSite=Strict, no Domain. Expire legacy refresh_token at /api/v1/auth and /. Old HTTPS cookies require fresh login. HTTP development retains refresh_token.
- Explicit linking POST /api/v1/auth/oidc/{provider}/link requires current password, configured MFA, active local SID, browser transaction and fresh provider auth_time (5 minutes), prompt=login and max_age=0. Identity owned by another local user cannot be taken over. Security settings UI added. Federated-only users without local password cannot use this linking route.
- Additive migration 0072: identity_links, oidc_transactions, oidc_sessions, oidc_logout_replays. No existing user IDs rewritten.

## Provider configuration
APP_URL=https://social.mangoecosystem.ru
AUTH_MODE=hybrid
MANGO_ID_ENABLED=true
MANGO_ID_ISSUER=https://id.mangoecosystem.ru/realms/mango-ecosystem
MANGO_ID_CLIENT_ID=socialnet-web
MANGO_ID_CLIENT_SECRET=<environment secret, never commit>
COOKIE_SECURE=true

Callback: https://social.mangoecosystem.ru/api/v1/auth/oidc/mango/callback
Custom callback: https://social.mangoecosystem.ru/api/v1/auth/oidc/custom/callback
Backchannel: https://social.mangoecosystem.ru/api/v1/auth/oidc/mango/backchannel
Post-logout redirect: https://social.mangoecosystem.ru/

## Verified locally
PASS: go test ./internal/config ./internal/auth ./internal/safehttp -count=1.
PASS: npx --yes --package typescript tsc -p web.
PASS: go test ./internal/httpapi -run 'TestAuthFlow|TestPasswordReset|TestChangePasswordAndSessions|TestIdentity' -count=1 against a NEW isolated postgres:17-alpine container socialnet-mango-audit-pg, port 127.0.0.1:55479. Test fixture drops ONLY that disposable database schema. Migration applied twice.
Identity DB tests cover exact identity reuse/issuer isolation, browser/provider state mismatch, state replay, targeted sid/sub logout, jti replay, explicit linking, takeover rejection and revoked linking session.
Signed logout negative tests cover wrong signature/issuer/audience, nonce presence, missing/bad event, missing jti/selectors, old/future iat and expiry. Cookie and one-use SID ticket tests pass. Live local WebSocket integration confirms targeted logout closes a connected SID with status1008. Trusted-address negative tests pass.

## Remaining acceptance and limitations
NOT_RUN: real Keycloak browser code flow, native Android UI, full CI, cross-tab RP logout, negative login ID-token cases and concurrent linking/login races.
Not implemented: administrator provider configuration/test UI, configurable scopes, discovery caching across requests, expired transaction cleanup. Optional MANGO_ID_TRUSTED_IPS (space-separated literal IPs) pins only the exact issuer host+port. RFC1918/ULA must be explicitly configured; metadata/link-local/loopback/CGNAT/reserved addresses are rejected. MANGO_ID_CA_FILE adds a PEM CA while retaining TLS hostname verification. CUSTOM_OIDC has corresponding settings. Other authorities retain the public-only safehttp policy; redirects and environment proxies are disabled.
Do not enable ecosystem in production before acceptance. Revert configuration to AUTH_MODE=standalone, MANGO_ID_ENABLED=false, CUSTOM_OIDC_ENABLED=false; retain additive tables and local user data.


## Isolated runtime acceptance (2026-11-30)
Linux API binary built with GOOS=linux GOARCH=amd64 CGO_ENABLED=0. Core packages compile: go test ./cmd/... ./internal/... -run '^$'. Dependency graph was reduced to required OIDC libraries; unrelated dependencies from downloaded foreign source trees were removed without reverting pre-existing chi version changes.
Disposable containers socialnet-mango-audit-api and socialnet-mango-audit-pg use mango-sso-audit_front. Caddy routes https://social.mango.localhost to socialnet-mango-audit-api:8080. No working application/database was changed.
PASS: HTTPS provider endpoint returns hybrid Mango configuration; authorization start returns 302 using real Keycloak issuer https://id.mango.localhost/realms/mango-ecosystem, pinned 172.29.231.2 and the local CA with certificate verification enabled. These checks prove discovery/connectivity only, not a completed user login.
PASS: TestIdentityDatabaseIsolation rerun against separate disposable identity_regression database, including explicit-link row locking and live WebSocket revocation. The browser acceptance database was not reset.
Pending: parent browser harness performs shared SSO login/logout acceptance; do not infer PASS from the authorization redirect alone.

Parent browser harness confirmed real Keycloak portal-to-SocialNet SSO: refresh and /api/v1/users/me returned 200 without a second password prompt. This is shared-browser SSO evidence, not native Android acceptance. Latest Linux binary including explicit-link row locking built successfully as .tmp-mango-audit/api.next. Runtime replacement was blocked by automatic execution policy; currently running API remains the preceding build until the isolated container is restarted with the new binary. Global backchannel acceptance remains pending.
