CREATE TABLE story_preferences (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 audience TEXT NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone','friends','only_me'))
);
CREATE FUNCTION story_audience_allows(viewer BIGINT, author BIGINT) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
 SELECT author=viewer OR (
 COALESCE((SELECT audience FROM story_preferences WHERE user_id=author),'everyone')='everyone'
 OR (COALESCE((SELECT audience FROM story_preferences WHERE user_id=author),'everyone')='friends'
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=viewer AND followee_id=author)
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=author AND followee_id=viewer)))
$$;
-- Videos used in stories also obey story privacy at their direct media URL.
ALTER FUNCTION video_visible_to(BIGINT,UUID) RENAME TO video_visible_without_story;
CREATE FUNCTION video_visible_to(viewer BIGINT, video UUID) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
 SELECT video_visible_without_story(viewer,video) AND (
 EXISTS(SELECT 1 FROM videos WHERE id=video AND owner_id=viewer)
 OR NOT EXISTS(SELECT 1 FROM stories WHERE video_id=video)
 OR EXISTS(SELECT 1 FROM stories WHERE video_id=video AND expires_at>now() AND story_audience_allows(viewer,author_id)))
$$;
