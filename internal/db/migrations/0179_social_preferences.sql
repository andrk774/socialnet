-- Existing accounts retain their feed and never publish listening activity by default.
ALTER TABLE feed_preferences
    ADD COLUMN recommendation_reset_at timestamptz,
    ADD COLUMN reduced_topics text[] NOT NULL DEFAULT '{}' CHECK (cardinality(reduced_topics) <= 100);

ALTER TABLE music_listen ADD COLUMN profile_status boolean NOT NULL DEFAULT false;
