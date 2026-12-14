-- Imported favorite metadata belongs to its owner. No provider account or URL is retained.
CREATE TABLE music_import_favorites (
    user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('artist','album')),
    artist text NOT NULL, title text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX music_import_favorite_unique
    ON music_import_favorites(user_id,kind,lower(artist),lower(title));

-- Replay a lost response without storing playlist names or provider identifiers.
CREATE TABLE music_list_receipts (
    user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_id uuid NOT NULL,
    fingerprint bytea NOT NULL,
    statuses text[] NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id,request_id)
);
