CREATE TABLE video_progress (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
 position_sec DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(position_sec>=0),
 watched_sec DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(watched_sec>=0),
 max_position DOUBLE PRECISION NOT NULL DEFAULT 0,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,video_id)
);
CREATE TABLE video_captions (
 video_id UUID PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
 content TEXT NOT NULL CHECK(octet_length(content)<=200000),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
