CREATE TABLE music_artist_subscriptions (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 artist TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,artist)
);
CREATE TABLE music_track_preferences (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
 genre TEXT NOT NULL DEFAULT '',
 hidden BOOLEAN NOT NULL DEFAULT false,
 PRIMARY KEY(user_id,track_id)
);
