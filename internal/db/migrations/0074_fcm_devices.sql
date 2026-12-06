CREATE TABLE fcm_devices (
 token text PRIMARY KEY CHECK (length(token) BETWEEN 20 AND 4096),
 user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 binding text NOT NULL CHECK (length(binding) = 36),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fcm_devices_user_idx ON fcm_devices(user_id);
