CREATE TABLE community_management (
 community_id BIGINT PRIMARY KEY REFERENCES communities(id) ON DELETE CASCADE,
 messages_enabled BOOLEAN NOT NULL DEFAULT true,
 bot_enabled BOOLEAN NOT NULL DEFAULT true,
 longpoll_enabled BOOLEAN NOT NULL DEFAULT false,
 events TEXT[] NOT NULL DEFAULT ARRAY['message_new','wall_post_new','wall_reply_new','group_join','group_leave']
);
CREATE TABLE community_bans (
 community_id BIGINT REFERENCES communities(id) ON DELETE CASCADE,
 user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(community_id,user_id)
);
CREATE TABLE community_invitations (
 community_id BIGINT REFERENCES communities(id) ON DELETE CASCADE,
 user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(community_id,user_id)
);
CREATE TABLE community_audit (
 id BIGSERIAL PRIMARY KEY, community_id BIGINT REFERENCES communities(id) ON DELETE CASCADE,
 actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
 role TEXT NOT NULL, action TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX community_audit_page ON community_audit(community_id,id DESC);
CREATE TABLE community_event_log (
 id BIGSERIAL PRIMARY KEY, community_id BIGINT REFERENCES communities(id) ON DELETE CASCADE,
 type TEXT NOT NULL, object JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX community_event_page ON community_event_log(community_id,id);
CREATE FUNCTION reject_banned_community_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM community_bans WHERE community_id=NEW.community_id AND user_id=NEW.user_id) THEN
  RAISE EXCEPTION 'community member is banned' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER reject_banned_member BEFORE INSERT OR UPDATE ON community_members FOR EACH ROW EXECUTE FUNCTION reject_banned_community_member();
