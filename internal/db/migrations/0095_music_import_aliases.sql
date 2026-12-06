-- Non-destructive library consolidation: original tracks and public links survive.
CREATE TABLE music_import_aliases (
    owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    duplicate_id uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    canonical_id uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    PRIMARY KEY (owner_id, duplicate_id),
    CHECK (duplicate_id <> canonical_id)
);
