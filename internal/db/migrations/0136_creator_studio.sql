-- Trial affects distribution, never grants access to a post.
ALTER TABLE posts ADD COLUMN trial_until timestamptz;
CREATE TABLE post_partners (
 post_id bigint REFERENCES posts ON DELETE CASCADE,
 user_id bigint REFERENCES users ON DELETE CASCADE,
 accepted boolean NOT NULL DEFAULT false,
 invited_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(post_id,user_id)
);
CREATE INDEX partners_inbox ON post_partners(user_id,accepted,post_id);
CREATE TABLE post_product (
 post_id bigint PRIMARY KEY REFERENCES posts ON DELETE CASCADE,
 product_id bigint NOT NULL REFERENCES market_products ON DELETE CASCADE
);
-- One row per viewer and clip. Only aggregate results are returned to creators.
CREATE TABLE clip_progress (
 post_id bigint REFERENCES posts ON DELETE CASCADE,
 video_id uuid REFERENCES videos ON DELETE CASCADE,
 user_id bigint REFERENCES users ON DELETE CASCADE,
 pct smallint NOT NULL CHECK(pct IN (1,25,50,75,95)),
 first_seen timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(post_id,video_id,user_id)
);
CREATE INDEX clip_progress_expiry ON clip_progress(first_seen);
CREATE TABLE community_studio (
 community_id bigint PRIMARY KEY REFERENCES communities ON DELETE CASCADE,
 words text NOT NULL DEFAULT '',
 links boolean NOT NULL DEFAULT false,
 auto_days int NOT NULL DEFAULT 0 CHECK(auto_days BETWEEN 0 AND 3650),
 price int NOT NULL DEFAULT 0 CHECK(price BETWEEN 0 AND 100000),
 city text NOT NULL DEFAULT '',
 blocked_count bigint NOT NULL DEFAULT 0,
 joined_count bigint NOT NULL DEFAULT 0
);
CREATE TABLE community_pass (
 community_id bigint REFERENCES communities ON DELETE CASCADE,
 user_id bigint REFERENCES users ON DELETE CASCADE,
 until_at timestamptz NOT NULL,
 PRIMARY KEY(community_id,user_id)
);
CREATE TABLE supporter_notes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 community_id bigint NOT NULL REFERENCES communities ON DELETE CASCADE,
 author_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 3000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX supporter_feed ON supporter_notes(community_id,id DESC);
-- Never attach a new message to an old endorsement.
CREATE FUNCTION expire_partners() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM post_partners WHERE post_id=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_post_partners AFTER UPDATE OF text,audience,deleted_at ON posts
 FOR EACH ROW WHEN (NEW.text IS DISTINCT FROM OLD.text OR NEW.audience IS DISTINCT FROM OLD.audience OR NEW.deleted_at IS NOT NULL)
 EXECUTE FUNCTION expire_partners();
