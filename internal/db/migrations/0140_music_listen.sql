-- Only the latest checkpoint per account. The live flag also requires a recent
-- heartbeat and a fresh friendship/privacy check on every read.
CREATE TABLE music_listen (
    user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    ids uuid[] NOT NULL CHECK (cardinality(ids) BETWEEN 1 AND 200),
    selected integer NOT NULL CHECK (selected >= 0 AND selected < cardinality(ids)),
    position_ms integer NOT NULL CHECK (position_ms BETWEEN 0 AND 86400000),
    playing boolean NOT NULL,
    sharing boolean NOT NULL,
    revision uuid NOT NULL DEFAULT gen_random_uuid(),
    saved_at timestamptz NOT NULL DEFAULT now()
);
