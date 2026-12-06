CREATE TABLE live_streams (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(char_length(title) BETWEEN 1 AND 120),
 starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','ended')),
 heartbeat_at TIMESTAMPTZ,
 peak_viewers INTEGER NOT NULL DEFAULT 0,
 recording_id UUID REFERENCES videos(id) ON DELETE SET NULL
);
CREATE TABLE live_viewers (
 stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 generation BIGINT NOT NULL DEFAULT 1,
 offer TEXT NOT NULL DEFAULT '' CHECK(octet_length(offer)<=100000),
 answer TEXT NOT NULL DEFAULT '' CHECK(octet_length(answer)<=100000),
 last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
 watch_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
 PRIMARY KEY(stream_id,user_id)
);
CREATE TABLE live_moderators (
 stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(stream_id,user_id)
);
CREATE TABLE live_chat (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
 author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL CHECK(char_length(body) BETWEEN 1 AND 1000),
 pinned BOOLEAN NOT NULL DEFAULT false,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE live_reactions (
 message_id BIGINT NOT NULL REFERENCES live_chat(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(message_id,user_id)
);
CREATE TABLE live_reminders (
 stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 notified BOOLEAN NOT NULL DEFAULT false,
 PRIMARY KEY(stream_id,user_id)
);
