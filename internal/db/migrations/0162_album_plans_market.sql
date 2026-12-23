-- All existing listings remain goods. Listing type is immutable after creation.
ALTER TABLE market_products ADD COLUMN is_service boolean NOT NULL DEFAULT false;

CREATE TABLE market_feedback (
    product_id bigint NOT NULL REFERENCES market_products(id) ON DELETE CASCADE,
    author_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating smallint NOT NULL CHECK(rating BETWEEN 1 AND 5),
    body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 800),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (product_id,author_id)
);

CREATE TABLE album_plans (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    album_id bigint NOT NULL REFERENCES photo_albums(id) ON DELETE CASCADE,
    author_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 160),
    event_at timestamptz,
    done boolean NOT NULL DEFAULT false,
    revision integer NOT NULL DEFAULT 1 CHECK(revision>0)
);
CREATE INDEX album_plans_by_album ON album_plans(album_id,event_at,id);
