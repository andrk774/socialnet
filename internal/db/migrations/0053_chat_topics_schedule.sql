CREATE TABLE chat_topics (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(char_length(title) BETWEEN 1 AND 100),
 creator_id BIGINT NOT NULL REFERENCES users(id),
 closed BOOLEAN NOT NULL DEFAULT false,
 UNIQUE(id,conversation_id)
);
ALTER TABLE messages ADD COLUMN topic_id BIGINT;
ALTER TABLE messages ADD CONSTRAINT message_topic_conversation FOREIGN KEY(topic_id,conversation_id) REFERENCES chat_topics(id,conversation_id);
CREATE INDEX messages_topic ON messages(conversation_id,topic_id,id);
CREATE TABLE scheduled_messages (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 topic_id BIGINT,
 body TEXT NOT NULL CHECK(char_length(body) BETWEEN 1 AND 4000),
 send_at TIMESTAMPTZ NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sent','failed','cancelled')),
 message_id BIGINT REFERENCES messages(id),
 error TEXT NOT NULL DEFAULT '',
 FOREIGN KEY(topic_id,conversation_id) REFERENCES chat_topics(id,conversation_id)
);
CREATE INDEX scheduled_messages_due ON scheduled_messages(send_at) WHERE status='pending';
