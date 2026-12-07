CREATE TABLE track_lyrics (
    track_id uuid PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    body text NOT NULL CHECK (char_length(body) <= 20000),
    updated_at timestamptz NOT NULL DEFAULT now()
);
