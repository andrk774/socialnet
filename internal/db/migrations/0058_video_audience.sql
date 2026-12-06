ALTER TABLE videos ADD COLUMN audience TEXT NOT NULL DEFAULT 'everyone' CHECK(audience IN ('everyone','friends','only_me'));
CREATE FUNCTION video_visible_to(viewer BIGINT, video UUID) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM videos v JOIN users u ON u.id=v.owner_id WHERE v.id=video AND v.status<>'removed' AND
 (v.owner_id=viewer OR (v.status='ready' AND u.banned_at IS NULL AND v.audience<>'only_me' AND u.profile_visibility<>'only_me'
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=viewer AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=viewer))
 AND ((v.audience='everyone' AND u.profile_visibility='everyone') OR
 (EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=viewer AND f.followee_id=u.id) AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=u.id AND f.followee_id=viewer))))))
$$;
