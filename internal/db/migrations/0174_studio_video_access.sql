-- Only the owner may attach a video with this flag. Existing posts keep their
-- previous semantics. Standalone video, profile, block and story checks still apply.
ALTER TABLE post_videos ADD COLUMN studio_guard BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX studio_guard_video_idx ON post_videos (video_id, post_id) WHERE studio_guard;

ALTER FUNCTION video_visible_to(BIGINT,UUID) RENAME TO video_visible_before_studio;
CREATE FUNCTION video_visible_to(viewer BIGINT, video UUID) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
 SELECT video_visible_before_studio(viewer,video) AND (
    EXISTS (SELECT 1 FROM videos v WHERE v.id=video AND v.owner_id=viewer)
    OR NOT EXISTS (
        -- The link is shared between posts. Every attached studio post must allow
        -- viewing it. Deleted posts stay private until the owner resets visibility.
        SELECT 1 FROM post_videos pv
        JOIN posts p ON p.id=pv.post_id
        LEFT JOIN communities c ON c.id=p.community_id
        WHERE pv.video_id=video AND pv.studio_guard AND NOT (
            p.hidden_at IS NULL AND p.deleted_at IS NULL AND
            CASE WHEN p.community_id IS NOT NULL THEN
                c.hidden_at IS NULL AND (c.visibility='open' OR EXISTS (
                    SELECT 1 FROM community_members m WHERE m.community_id=c.id AND m.user_id=viewer))
            ELSE
                p.audience='everyone'
                OR (p.audience='friends'
                    AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id=viewer AND f.followee_id=p.author_id)
                    AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id=p.author_id AND f.followee_id=viewer))
                OR (p.audience='list' AND EXISTS (
                    SELECT 1 FROM post_audience pa WHERE pa.post_id=p.id AND pa.user_id=viewer))
            END
        )
    )
 )
$$;
