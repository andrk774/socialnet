-- Only public submissions enter the automated review queue. Reuse the service
-- sender, existing moderation permissions, decisions and audit log.
CREATE INDEX posts_review_author ON posts(author_id,created_at DESC) WHERE deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX comments_review_author ON comments(author_id,created_at DESC) WHERE deleted_at IS NULL AND hidden_at IS NULL;

CREATE FUNCTION queue_public_spam_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 target_kind text := TG_ARGV[0];
 parent bigint;
 copies int;
 linked int;
 explanation text;
BEGIN
 IF NEW.deleted_at IS NOT NULL OR NEW.hidden_at IS NOT NULL OR length(btrim(NEW.text))<12 THEN RETURN NEW; END IF;
 IF target_kind='comment' THEN parent:=NEW.post_id; ELSE parent:=NEW.id; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM posts p JOIN users u ON u.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
   WHERE p.id=parent AND p.deleted_at IS NULL AND p.hidden_at IS NULL AND u.banned_at IS NULL
   AND ((p.community_id IS NULL AND p.audience='everyone' AND u.profile_visibility='everyone')
        OR (c.visibility='open' AND c.hidden_at IS NULL))
 ) THEN RETURN NEW; END IF;

 -- Bound work during bursts. Never look at chats, private posts or closed groups.
 WITH candidates AS (
   (SELECT id AS pid, text AS body FROM posts
    WHERE target_kind='post' AND author_id=NEW.author_id AND created_at>now()-interval '5 minutes'
          AND deleted_at IS NULL AND hidden_at IS NULL ORDER BY created_at DESC LIMIT 32)
   UNION ALL
   (SELECT post_id, text FROM comments
    WHERE target_kind='comment' AND author_id=NEW.author_id AND created_at>now()-interval '5 minutes'
          AND deleted_at IS NULL AND hidden_at IS NULL ORDER BY created_at DESC LIMIT 32)
 )
 SELECT count(*) FILTER(WHERE lower(btrim(body))=lower(btrim(NEW.text))),
        count(*) FILTER(WHERE body ~* '(https?://|www[.]|t[.]me/)')
 INTO copies, linked
 FROM candidates x JOIN posts p ON p.id=x.pid JOIN users u ON u.id=p.author_id
 LEFT JOIN communities c ON c.id=p.community_id
 WHERE p.deleted_at IS NULL AND p.hidden_at IS NULL AND u.banned_at IS NULL
 AND ((p.community_id IS NULL AND p.audience='everyone' AND u.profile_visibility='everyone')
      OR (c.visibility='open' AND c.hidden_at IS NULL));

 IF copies IN (3,10,20) THEN
   explanation:=format('Возможный спам. Одинаковый текст опубликован %s раз за 5 минут.',copies);
 ELSIF linked IN (6,15,25) AND NEW.text ~* '(https?://|www[.]|t[.]me/)' THEN
   explanation:=format('Подозрительная активность. Публикаций со ссылками за 5 минут — %s.',linked);
 ELSE RETURN NEW;
 END IF;
 INSERT INTO reports(reporter_id,target_type,target_id,reason)
 SELECT id,target_kind,NEW.id,explanation FROM users WHERE system_identity='service'
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER review_post_spam AFTER INSERT ON posts FOR EACH ROW EXECUTE FUNCTION queue_public_spam_review('post');
CREATE TRIGGER review_comment_spam AFTER INSERT ON comments FOR EACH ROW EXECUTE FUNCTION queue_public_spam_review('comment');
