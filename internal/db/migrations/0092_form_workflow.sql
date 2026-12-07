CREATE TABLE form_submissions (
 id uuid PRIMARY KEY,
 sender_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 recipient_id bigint NOT NULL REFERENCES users(id),
 title text NOT NULL,
 payload jsonb NOT NULL,
 payload_hash text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','retry','done','blocked')),
 attempts integer NOT NULL DEFAULT 0,
 next_attempt timestamptz NOT NULL DEFAULT now(),
 last_error text NOT NULL DEFAULT '',
 result jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX form_submissions_pending ON form_submissions(next_attempt) WHERE status IN ('queued','retry');
