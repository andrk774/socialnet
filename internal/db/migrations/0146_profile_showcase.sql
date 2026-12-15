CREATE TABLE profile_showcases (
    user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme text NOT NULL CHECK(theme IN ('default','sea','plum','sunset','forest')),
    blocks text[] NOT NULL,
    cover_video uuid REFERENCES videos(id) ON DELETE SET NULL,
    avatar_video uuid REFERENCES videos(id) ON DELETE SET NULL,
    track uuid REFERENCES tracks(id) ON DELETE SET NULL,
    revision bigint NOT NULL DEFAULT 1
);

-- An absent sample predates second-by-second analytics. Never count it as a drop-off.
ALTER TABLE clip_progress ADD COLUMN played_seconds smallint[] NOT NULL DEFAULT '{}';
CREATE INDEX stories_author_archive_idx ON stories(author_id,id DESC);
