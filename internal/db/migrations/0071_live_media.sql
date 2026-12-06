ALTER TABLE live_streams ADD COLUMN transport text NOT NULL DEFAULT 'peer' CHECK (transport IN ('peer','server'));
CREATE TABLE live_media_sessions (
 stream_id bigint NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 location text NOT NULL,
 PRIMARY KEY(stream_id,user_id)
);
