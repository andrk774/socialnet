CREATE TABLE error_groups (
 fingerprint text PRIMARY KEY CHECK(length(fingerprint)=64),
 source text NOT NULL CHECK(source IN ('server','web')),
 exception_type text NOT NULL,
 component text NOT NULL,
 frames jsonb NOT NULL,
 occurrences bigint NOT NULL DEFAULT 1,
 first_seen timestamptz NOT NULL DEFAULT now(),
 last_seen timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz
);
CREATE INDEX error_groups_recent ON error_groups(last_seen DESC);
