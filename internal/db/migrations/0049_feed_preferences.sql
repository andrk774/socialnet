CREATE TABLE feed_preferences (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    topics TEXT[] NOT NULL DEFAULT '{}',
    hidden_topics TEXT[] NOT NULL DEFAULT '{}',
    hidden_words TEXT[] NOT NULL DEFAULT '{}',
    hidden_authors BIGINT[] NOT NULL DEFAULT '{}',
    CHECK (cardinality(topics) <= 100),
    CHECK (cardinality(hidden_topics) <= 100),
    CHECK (cardinality(hidden_words) <= 100),
    CHECK (cardinality(hidden_authors) <= 100)
);
