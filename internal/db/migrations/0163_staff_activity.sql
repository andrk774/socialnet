-- Opt in per type, with no copies of searches, titles or addresses.
ALTER TABLE staff_access_reviews DROP CONSTRAINT staff_access_reviews_scope_check;
ALTER TABLE staff_access_reviews ADD CONSTRAINT staff_access_reviews_scope_check
 CHECK (scope IN ('messages','photos','search','logins','videos','music'));
CREATE TABLE support_activity_shares (
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope text NOT NULL CHECK (scope IN ('videos','music')),
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(user_id,scope)
);
CREATE INDEX staff_activity_open ON staff_access_reviews(subject_id,scope,expires_at)
 WHERE revoked_at IS NULL AND scope IN ('videos','music');
