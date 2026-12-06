CREATE TABLE resumable_uploads (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 title TEXT NOT NULL,
 size_bytes BIGINT NOT NULL CHECK(size_bytes BETWEEN 1 AND 1073741824),
 response JSONB,
 expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '48 hours'
);
CREATE TABLE resumable_chunks (
 upload_id BIGINT NOT NULL REFERENCES resumable_uploads(id) ON DELETE CASCADE,
 part INTEGER NOT NULL CHECK(part>=0 AND part<2048),
 data BYTEA NOT NULL CHECK(octet_length(data) BETWEEN 1 AND 524288),
 PRIMARY KEY(upload_id,part)
);
