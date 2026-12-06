ALTER TABLE community_members DROP CONSTRAINT community_members_role_check;
ALTER TABLE community_members ADD CONSTRAINT community_members_role_check CHECK(role IN ('owner','admin','moderator','editor','member'));
CREATE TABLE community_sections (
 community_id BIGINT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 section TEXT NOT NULL CHECK(section IN ('wiki','discussions','photos','videos','files','events')),
 read_role TEXT NOT NULL DEFAULT 'everyone' CHECK(read_role IN ('everyone','member','editor','moderator','admin','owner')),
 write_role TEXT NOT NULL DEFAULT 'editor' CHECK(write_role IN ('member','editor','moderator','admin','owner')),
 PRIMARY KEY(community_id,section)
);
CREATE TABLE community_pages (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 community_id BIGINT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 section TEXT NOT NULL CHECK(section IN ('wiki','discussions','photos','videos','files','events')),
 title TEXT NOT NULL CHECK(char_length(title) BETWEEN 1 AND 120),
 body TEXT NOT NULL CHECK(char_length(body)<=20000),
 revision BIGINT NOT NULL DEFAULT 1,
 editor_id BIGINT NOT NULL REFERENCES users(id),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX community_pages_section ON community_pages(community_id,section,id);
CREATE TABLE community_page_versions (
 page_id BIGINT NOT NULL REFERENCES community_pages(id) ON DELETE CASCADE,
 revision BIGINT NOT NULL,
 title TEXT NOT NULL,
 body TEXT NOT NULL,
 editor_id BIGINT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(page_id,revision)
);
