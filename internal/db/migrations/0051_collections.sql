CREATE TABLE collections (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(char_length(title) BETWEEN 1 AND 100),
 visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','public')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX collections_owner ON collections(owner_id,id);
CREATE TABLE collection_items (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 collection_id BIGINT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('post','photo','video','link')),
 target TEXT NOT NULL CHECK(length(target) BETWEEN 1 AND 2048),
 UNIQUE(collection_id,kind,target)
);
