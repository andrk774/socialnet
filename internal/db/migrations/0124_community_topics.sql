CREATE TABLE community_topics (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 community_id BIGINT NOT NULL REFERENCES communities ON DELETE CASCADE,
 author_id BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
 title TEXT NOT NULL,
 body TEXT NOT NULL,
 pinned BOOLEAN NOT NULL DEFAULT false,
 closed BOOLEAN NOT NULL DEFAULT false,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX community_topics_by_group ON community_topics(community_id,pinned DESC,id DESC);
CREATE TABLE community_topic_replies (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 topic_id BIGINT NOT NULL REFERENCES community_topics ON DELETE CASCADE,
 author_id BIGINT NOT NULL REFERENCES users ON DELETE CASCADE,
 body TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX community_topic_replies_by_topic ON community_topic_replies(topic_id,id);
