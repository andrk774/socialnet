ALTER TABLE conversation_state
    ADD COLUMN chat_folder TEXT NOT NULL DEFAULT '' CHECK (chat_folder IN ('','work')),
    ADD COLUMN draft_enabled BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN draft_enc BYTEA CHECK (draft_enc IS NULL OR (draft_enabled AND octet_length(draft_enc)<=17000)),
    ADD COLUMN draft_revision BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN last_auto_reply_at TIMESTAMPTZ;
ALTER TABLE conversations
    ADD COLUMN channel_since TIMESTAMPTZ CHECK (channel_since IS NULL OR (kind='group' AND event_id IS NULL)),
    ADD COLUMN has_encrypted BOOLEAN NOT NULL DEFAULT false;

-- Remember even after a message is deleted. Cloud drafts and automatic replies
-- are never enabled on a conversation used for end-to-end encrypted traffic.
UPDATE conversations c SET has_encrypted=true WHERE c.kind='direct' AND EXISTS (
    SELECT 1 FROM messages m LEFT JOIN message_trash t ON t.message_id=m.id
    WHERE m.conversation_id=c.id AND (m.ciphertext IS NOT NULL OR t.ciphertext IS NOT NULL)
);
CREATE TABLE chat_business (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    auto_reply TEXT NOT NULL CHECK (char_length(auto_reply)<=1000),
    templates TEXT[] NOT NULL CHECK (cardinality(templates)<=12)
);
ALTER TABLE voices ADD COLUMN allow_transcription BOOLEAN NOT NULL DEFAULT false;
