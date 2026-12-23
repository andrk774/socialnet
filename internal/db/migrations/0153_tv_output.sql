-- Short-lived, single-controller links. No credentials or account data on the TV.
CREATE TABLE tv_links (
    screen bytea PRIMARY KEY,
    pin bytea UNIQUE,
    controller bytea UNIQUE,
    owner_id bigint REFERENCES users(id) ON DELETE CASCADE,
    challenge text NOT NULL DEFAULT '',
    confirmed boolean NOT NULL DEFAULT false,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes',
    seen_at timestamptz NOT NULL DEFAULT now(),
    revision bigint NOT NULL DEFAULT 0,
    applied bigint NOT NULL DEFAULT 0,
    command text NOT NULL DEFAULT '',
    target_ms integer NOT NULL DEFAULT 0,
    target_index integer NOT NULL DEFAULT 0,
    playlist jsonb NOT NULL DEFAULT '[]',
    item_index integer NOT NULL DEFAULT 0,
    position_ms integer NOT NULL DEFAULT 0,
    duration_ms integer NOT NULL DEFAULT 0,
    playback text NOT NULL DEFAULT 'idle'
);
CREATE INDEX tv_links_expiration ON tv_links(expires_at);
