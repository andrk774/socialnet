CREATE TABLE user_profile_sections (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 section TEXT NOT NULL,
 fields JSONB NOT NULL DEFAULT '{}',
 items JSONB NOT NULL DEFAULT '[]',
 visibility TEXT NOT NULL DEFAULT 'only_me' CHECK(visibility IN ('only_me','friends','everyone')),
 revision BIGINT NOT NULL DEFAULT 1,
 PRIMARY KEY(user_id,section)
);
