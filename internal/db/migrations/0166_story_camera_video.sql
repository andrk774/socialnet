-- Camera recordings must never turn into ordinary public videos after story deletion.
ALTER TABLE videos ADD COLUMN story_only boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS stories_camera_video_until ON stories(video_id, expires_at) WHERE video_id IS NOT NULL;

ALTER FUNCTION video_visible_to(BIGINT, UUID) RENAME TO video_visible_library;
CREATE FUNCTION video_visible_to(viewer BIGINT, video UUID) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM videos v WHERE v.id=video AND v.story_only)
 THEN EXISTS(
   SELECT 1 FROM videos v JOIN users u ON u.id=v.owner_id
   WHERE v.id=video AND v.status<>'removed' AND u.deleted_at IS NULL AND u.banned_at IS NULL AND
   (v.owner_id=viewer OR (
     v.status='ready'
     AND (u.profile_visibility='everyone' OR (u.profile_visibility='friends'
       AND EXISTS(SELECT FROM follows f WHERE f.follower_id=viewer AND f.followee_id=u.id)
       AND EXISTS(SELECT FROM follows f WHERE f.follower_id=u.id AND f.followee_id=viewer)))
     AND NOT EXISTS(SELECT FROM blocks b WHERE (b.blocker_id=viewer AND b.blocked_id=u.id)
                                            OR (b.blocker_id=u.id AND b.blocked_id=viewer))
     AND EXISTS(SELECT FROM stories s WHERE s.video_id=v.id AND s.author_id=u.id
                AND s.expires_at>now() AND story_audience_allows(viewer,u.id))
   )))
 ELSE video_visible_library(viewer,video) END
$$;
