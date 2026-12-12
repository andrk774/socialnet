CREATE TABLE message_reactions (
    conversation_id BIGINT NOT NULL,
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL,
    emoji TEXT NOT NULL CHECK (emoji IN ('👍','❤️','😂','😮','😢','🔥')),
    PRIMARY KEY (message_id,user_id),
    FOREIGN KEY (conversation_id,user_id)
        REFERENCES conversation_state(conversation_id,user_id) ON DELETE CASCADE
);
CREATE INDEX message_reactions_member ON message_reactions(conversation_id,user_id);
