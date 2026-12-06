CREATE TABLE message_requests (
 sender_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 client_id uuid NOT NULL,
 payload_hash bytea NOT NULL,
 message_id bigint NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
 PRIMARY KEY(sender_id,client_id)
);
