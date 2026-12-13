-- No backfill. Consent belongs to the account and revocation removes all saved queries.
CREATE TABLE search_history_preferences (
    user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    enabled_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE search_history (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES search_history_preferences(user_id) ON DELETE CASCADE,
    query text NOT NULL CHECK (char_length(query) BETWEEN 2 AND 64),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX search_history_recent ON search_history(user_id, id DESC);
CREATE INDEX search_history_expiry ON search_history(created_at);

ALTER TABLE staff_access_reviews DROP CONSTRAINT staff_access_reviews_scope_check;
ALTER TABLE staff_access_reviews ADD CONSTRAINT staff_access_reviews_scope_check
    CHECK (scope IN ('messages', 'photos', 'search'));
