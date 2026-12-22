-- A private profile belongs to the existing authenticated SocialNet account.
CREATE TABLE learn_profiles (
    user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    revision bigint NOT NULL CHECK (revision > 0),
    profile jsonb NOT NULL CHECK (jsonb_typeof(profile) = 'object')
);
