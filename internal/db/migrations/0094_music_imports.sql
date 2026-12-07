-- Import receipts are scoped to the authenticated owner. No source URLs/tokens.
CREATE TABLE music_track_imports (
 owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 import_key text NOT NULL CHECK (length(import_key) BETWEEN 1 AND 100),
 track_id uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
 fingerprint bytea NOT NULL,
 PRIMARY KEY (owner_id, import_key)
);
CREATE TABLE music_playlist_imports (
 owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 import_key text NOT NULL CHECK (length(import_key) BETWEEN 1 AND 100),
 playlist_id bigint NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
 PRIMARY KEY (owner_id, import_key),
 UNIQUE (playlist_id)
);
