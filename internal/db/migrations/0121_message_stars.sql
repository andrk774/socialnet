-- Private account bookmarks, removed when the user leaves a conversation.
CREATE TABLE message_stars (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    conversation_id BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, message_id),
    FOREIGN KEY (conversation_id, user_id)
        REFERENCES conversation_state(conversation_id, user_id) ON DELETE CASCADE
);
CREATE INDEX message_stars_conversation_idx ON message_stars(user_id, conversation_id, message_id);
