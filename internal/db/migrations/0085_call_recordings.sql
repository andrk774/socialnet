-- Kept independently from rooms so deleting a conversation cannot orphan media.
-- The worker deletes files before deleting their metadata; API always checks the room.
CREATE TABLE call_recordings (
    id uuid PRIMARY KEY,
    room_id uuid NOT NULL,
    owner_id bigint NOT NULL,
    size bigint NOT NULL CHECK (size > 0 AND size <= 268435456),
    mime text NOT NULL CHECK (mime IN ('video/webm','video/mp4')),
    sha256 bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX call_recordings_room ON call_recordings(room_id, created_at);
