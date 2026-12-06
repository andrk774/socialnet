-- Server-owned senders cannot log in or acquire administrative privileges.
ALTER TABLE users ADD COLUMN system_identity text UNIQUE CHECK (system_identity IN ('service','team'));
ALTER TABLE users ADD CONSTRAINT system_identity_credentials CHECK
 (system_identity IS NULL OR (password_hash='!bot' AND role='user' AND email::text LIKE '%@notifications.invalid'));
DO $$
DECLARE kind text; uid bigint; handle text;
BEGIN
 FOREACH kind IN ARRAY ARRAY['service','team'] LOOP
  handle := 'sys_' || substr(md5(random()::text || clock_timestamp()::text),1,24);
  INSERT INTO users(email,username,password_hash,first_name,system_identity,searchable)
   VALUES(handle || '@notifications.invalid',handle,'!bot',
    CASE kind WHEN 'team' THEN 'Команда SocialNet' ELSE 'Сервис SocialNet' END,kind,false) RETURNING id INTO uid;
  INSERT INTO account_labels(user_id,kind,assigned_by) VALUES(uid,kind,uid);
 END LOOP;
END $$;
ALTER TABLE notifications ADD COLUMN body text NOT NULL DEFAULT '' CHECK(char_length(body)<=4000);
ALTER TABLE notifications ADD COLUMN conversation_id bigint REFERENCES conversations(id) ON DELETE SET NULL;
-- Keep receipts even if the recipient clears notifications or removes a message.
CREATE TABLE admin_notification_requests (
 actor_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 recipient_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 payload_hash bytea NOT NULL,
 notification_id bigint NOT NULL,
 message_id bigint NOT NULL,
 conversation_id bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,request_id)
);

-- Snapshot recipients once; a worker resumes a broadcast after an API restart.
CREATE TABLE admin_notification_batches (
 actor_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 payload_hash bytea NOT NULL,
 kind text NOT NULL CHECK(kind IN ('service','team')),
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 4000),
 recipients bigint[] NOT NULL,
 processed integer NOT NULL DEFAULT 0,
 skipped integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','completed','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,request_id)
);
CREATE INDEX admin_notification_batches_pending ON admin_notification_batches(created_at) WHERE status='queued';
