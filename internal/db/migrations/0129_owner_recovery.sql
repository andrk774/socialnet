ALTER TABLE reports ADD COLUMN submitted_excerpt text CHECK (submitted_excerpt IS NULL OR (char_length(submitted_excerpt) BETWEEN 1 AND 4000 AND target_type='message'));
ALTER TABLE users ADD COLUMN password_reset_required boolean NOT NULL DEFAULT false;
CREATE TABLE message_trash (
 message_id bigint PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
 owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body text NOT NULL, ciphertext bytea, nonce bytea,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '720 hours'
);
CREATE INDEX message_trash_expiry ON message_trash(expires_at);
CREATE INDEX message_trash_owner ON message_trash(owner_id,message_id DESC);
CREATE TABLE message_trash_files (
 message_id bigint REFERENCES message_trash(message_id) ON DELETE CASCADE,
 position smallint NOT NULL, kind text NOT NULL,
 media_id uuid REFERENCES media(id) ON DELETE CASCADE,
 track_id uuid REFERENCES tracks(id) ON DELETE CASCADE,
 voice_id uuid REFERENCES voices(id) ON DELETE CASCADE,
 document_id uuid REFERENCES documents(id) ON DELETE CASCADE,
 PRIMARY KEY(message_id,position)
);
