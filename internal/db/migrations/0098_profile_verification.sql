CREATE TABLE profile_verifications (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','revoked')),
 category TEXT NOT NULL CHECK(category IN ('person','creator','organization')),
 evidence_url TEXT NOT NULL,
 statement TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '',
 submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 reviewed_at TIMESTAMPTZ,
 reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX profile_verifications_queue ON profile_verifications(status,submitted_at);
