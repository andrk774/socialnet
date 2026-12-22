package store

import (
	"context"
	"time"
)

// Preferences, subscriptions and recent playback stay scoped to the viewer.
// Do not use public views as a history signal. Deleting playback history must
// also remove its influence here, without having to reset a separate profile.
func (s *Store) rankVideoPage(ctx context.Context, viewer int64, posts []Post, clips bool) ([]Post, error) {
	ids := make([]int64, len(posts))
	for i := range posts {
		ids[i] = posts[i].ID
	}
	rows, err := s.pool.Query(ctx, `WITH saved AS MATERIALIZED (
		SELECT v.id,v.owner_id FROM saved_videos s JOIN videos v ON v.id=s.video_id
		WHERE s.user_id=$1 AND v.status='ready' AND video_visible_to($1,v.id)
		ORDER BY s.created_at DESC,v.id LIMIT 100
	), watched AS MATERIALIZED (
		SELECT v.id,v.owner_id FROM video_progress h JOIN videos v ON v.id=h.video_id
		WHERE h.user_id=$1 AND v.status='ready' AND video_visible_to($1,v.id)
		  AND v.duration_sec>0 AND h.watched_sec>=least(15,v.duration_sec*0.5)
		ORDER BY h.updated_at DESC,v.id LIMIT 100
	), completed AS MATERIALIZED (
        SELECT cp.post_id,cp.video_id FROM clip_progress cp JOIN videos v ON v.id=cp.video_id
        WHERE $3 AND cp.user_id=$1 AND cp.post_id=ANY($2)
          AND cp.first_seen>now()-interval '30 days' AND v.duration_sec BETWEEN 1 AND 180
          AND v.status='ready' AND video_visible_to($1,v.id)
          AND (SELECT count(DISTINCT sec) FROM unnest(cp.played_seconds) sec
               WHERE sec BETWEEN 1 AND v.duration_sec) >= v.duration_sec*0.75
    )
    SELECT p.id,
		(SELECT count(*) FROM post_hashtags ph JOIN hashtags t ON t.id=ph.hashtag_id
		 WHERE ph.post_id=p.id AND lower(t.tag::text)=ANY(fp.topics)),
		EXISTS(SELECT 1 FROM saved WHERE owner_id=p.author_id),
		EXISTS(SELECT 1 FROM watched WHERE owner_id=p.author_id),
		CASE WHEN p.community_id IS NULL THEN
			EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followee_id=p.author_id)
		ELSE EXISTS(SELECT 1 FROM community_members m WHERE m.user_id=$1 AND m.community_id=p.community_id) END,
		NOT EXISTS(SELECT 1 FROM post_videos pv JOIN videos v ON v.id=pv.video_id
		 WHERE pv.post_id=p.id AND v.status='ready' AND video_visible_to($1,v.id)
		   AND (NOT $3 OR v.duration_sec BETWEEN 1 AND 180)
           AND NOT EXISTS(SELECT 1 FROM completed WHERE post_id=p.id AND video_id=v.id)
           AND NOT EXISTS(SELECT 1 FROM watched WHERE id=v.id)
		   AND NOT EXISTS(SELECT 1 FROM saved WHERE id=v.id))
	FROM posts p LEFT JOIN feed_preferences fp ON fp.user_id=$1
	WHERE p.id=ANY($2)`, viewer, ids, clips)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	signals := make(map[int64]recommendationSignal, len(posts))
	reasons := make(map[int64]string, len(posts))
	for rows.Next() {
		var id int64
		var saved, watched, subscribed bool
		var signal recommendationSignal
		if err := rows.Scan(&id, &signal.topics, &saved, &watched, &subscribed, &signal.seen); err != nil {
			return nil, err
		}
		signal.familiar = saved || watched || subscribed
		signals[id] = signal
		if signal.topics == 0 {
			switch {
			case subscribed:
				reasons[id] = "Из ваших подписок"
			case saved:
				reasons[id] = "Автор из «Смотреть позже»"
			case watched:
				reasons[id] = "Автор из истории просмотра"
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Reuse the feed's recency, popularity and source diversity rules. An
	// entire post is demoted only after all its visible clips are familiar.
	posts, err = s.rankRecommendedPosts(ctx, viewer, posts, signals, time.Now(), 3)
	if err != nil {
		return nil, err
	}
	for i := range posts {
		if reason := reasons[posts[i].ID]; reason != "" {
			posts[i].RecommendationReason = reason
		}
	}
	return posts, nil
}
