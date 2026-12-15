-- A listing belongs to the uploaded recording, never to an artist name shared by other users.
CREATE TABLE track_concerts (
    track_id uuid PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    concert_date date NOT NULL,
    place text NOT NULL CHECK (char_length(place) BETWEEN 1 AND 80),
    venue text NOT NULL CHECK (char_length(venue) BETWEEN 1 AND 160)
);

CREATE TABLE track_releases (
    track_id uuid PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    album text NOT NULL CHECK (char_length(album) <= 120),
    position integer NOT NULL CHECK (position BETWEEN 0 AND 999),
    explicit boolean NOT NULL DEFAULT false,
    adult boolean NOT NULL DEFAULT false
);
CREATE INDEX track_releases_album_idx ON track_releases (album, position) WHERE album <> '';
