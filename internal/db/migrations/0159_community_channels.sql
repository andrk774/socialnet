-- Interest badges are presentation only. Community permissions stay on community_members.
CREATE TABLE community_channels (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 community_id BIGINT NOT NULL REFERENCES communities ON DELETE CASCADE,
 title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 48),
 badge TEXT NOT NULL CHECK (length(btrim(badge)) BETWEEN 1 AND 32),
 UNIQUE (community_id,id)
);
CREATE UNIQUE INDEX community_channel_title ON community_channels(community_id,lower(title));
CREATE TABLE community_interests (
 community_id BIGINT NOT NULL,
 channel_id BIGINT NOT NULL,
 user_id BIGINT NOT NULL,
 PRIMARY KEY (community_id,channel_id,user_id),
 FOREIGN KEY (community_id,channel_id) REFERENCES community_channels(community_id,id) ON DELETE CASCADE,
 FOREIGN KEY (community_id,user_id) REFERENCES community_members(community_id,user_id) ON DELETE CASCADE
);
ALTER TABLE community_topics
 ADD COLUMN channel_id BIGINT,
 ADD COLUMN tag TEXT NOT NULL DEFAULT 'discussion' CHECK(tag IN ('discussion','question','announcement')),
 ADD COLUMN solution_id BIGINT REFERENCES community_topic_replies(id) ON DELETE SET NULL,
 ADD FOREIGN KEY (community_id,channel_id) REFERENCES community_channels(community_id,id);
CREATE INDEX community_topic_channel ON community_topics(community_id,channel_id,pinned DESC,id DESC);
