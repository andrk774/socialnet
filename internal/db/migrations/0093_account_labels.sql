-- Public identity marks are independent of permissions and editable only by administrators.
CREATE TABLE account_labels (
 user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('team','service')),
 assigned_by bigint NOT NULL REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
