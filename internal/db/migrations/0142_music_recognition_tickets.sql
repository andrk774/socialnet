ALTER TABLE track_concerts ADD COLUMN ticket_url text NOT NULL DEFAULT ''
    CHECK (octet_length(ticket_url) <= 2048);

-- One row per recording. A NULL signature holds a short worker lease or retry delay.
-- Only catalog audio is indexed. Microphone queries are never persisted.
CREATE TABLE track_fingerprints (
    track_id uuid PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    signature bytea,
    retry_at timestamptz NOT NULL
);
