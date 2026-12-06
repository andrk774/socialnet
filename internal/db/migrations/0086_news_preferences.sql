CREATE TABLE news_preferences (
    user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    shared boolean NOT NULL DEFAULT true,
    career boolean NOT NULL DEFAULT true,
    sources text[] NOT NULL DEFAULT '{}',
    CHECK (cardinality(sources) <= 6)
);
