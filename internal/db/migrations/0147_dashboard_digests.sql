-- Keep the original missed-notification preference. Content recommendations
-- are independent, explicit opt-ins, including for existing accounts.
ALTER TABLE notification_settings
    ADD COLUMN digest_frequency TEXT NOT NULL DEFAULT 'daily'
        CHECK (digest_frequency IN ('daily','weekly')),
    ADD COLUMN digest_categories TEXT[] NOT NULL DEFAULT '{}'
        CHECK (digest_categories <@ ARRAY['posts','people','communities','reactions','releases','concerts']::text[]),
    ADD COLUMN digest_key UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    ADD COLUMN digest_checked_at TIMESTAMPTZ;

-- A single, revisioned experiment. No rollout on migration.
CREATE TABLE recommendation_policy (
    singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
    mode TEXT NOT NULL CHECK (mode IN ('balanced','recent','diverse')),
    rollout SMALLINT NOT NULL CHECK (rollout BETWEEN 0 AND 100),
    revision BIGINT NOT NULL DEFAULT 1,
    CHECK (mode <> 'balanced' OR rollout = 0)
);
INSERT INTO recommendation_policy (mode,rollout) VALUES ('balanced',0);
