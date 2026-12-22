package store

import (
	"context"
	"strings"
)

// Search keeps the same visibility predicate as the normal post reader.
func (s *Store) SearchPosts(ctx context.Context, viewer int64, q string, limit int, clips bool) ([]Post, error) {
	ids := s.searchCandidates(ctx, "posts", q, limit)
	selectSQL := postSelect
	if clips {
		// Only return playable short videos, including in mixed-media posts.
		selectSQL = strings.Replace(selectSQL, "pv.post_id = p.id AND v.status = 'ready'", "pv.post_id = p.id AND v.status = 'ready' AND v.duration_sec BETWEEN 1 AND 180", 1)
	}
	return s.queryPosts(ctx, selectSQL+` WHERE `+postVisible+`
 AND (($5::text[] IS NULL AND lower(p.text) LIKE $2) OR p.id::text=ANY($5) OR EXISTS(SELECT 1 FROM post_videos pv JOIN videos v ON v.id=pv.video_id WHERE pv.post_id=p.id AND video_visible_to($1,v.id) AND v.status='ready' AND (NOT $4 OR v.duration_sec BETWEEN 1 AND 180) AND lower(v.title) LIKE $2))
 AND (NOT $4 OR EXISTS(SELECT 1 FROM post_videos pv JOIN videos v ON v.id=pv.video_id WHERE pv.post_id=p.id AND video_visible_to($1,v.id) AND v.status='ready' AND v.duration_sec BETWEEN 1 AND 180))
 ORDER BY array_position($5::text[],p.id::text),p.id DESC LIMIT $3`, viewer, likePattern(q), limit, clips, ids)
}

func (s *Store) SearchVideos(ctx context.Context, viewer int64, q string, limit int) ([]Video, error) {
	ids := s.searchCandidates(ctx, "videos", q, limit)
	rows, err := s.pool.Query(ctx, `SELECT `+videoCols+` FROM videos WHERE status='ready' AND video_visible_to($1,id)
 AND EXISTS(SELECT 1 FROM users u WHERE u.id=videos.owner_id AND u.deleted_at IS NULL)
 AND EXISTS(SELECT 1 FROM post_videos pv JOIN posts p ON p.id=pv.post_id JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id WHERE pv.video_id=videos.id AND `+postVisible+`)
 AND (($4::text[] IS NULL AND lower(title || ' ' || description) LIKE $2) OR id::text=ANY($4))
 ORDER BY array_position($4::text[],id::text),created_at DESC,id LIMIT $3`, viewer, likePattern(q), limit, ids)
	if err != nil {
		return nil, err
	}
	return scanVideos(rows)
}

func (s *Store) VideoFeed(ctx context.Context, viewer, before int64, limit int, mode, q, topic string, author int64) ([]Post, error) {
	selectSQL := postSelect
	if mode == "saved" {
		selectSQL = strings.Replace(selectSQL, "pv.post_id = p.id AND v.status = 'ready'", "pv.post_id = p.id AND EXISTS(SELECT 1 FROM saved_videos sv WHERE sv.user_id=$1 AND sv.video_id=v.id) AND v.status = 'ready'", 1)
	}
	where := postVisible
	if mode == "recommended" {
		selectSQL += ` LEFT JOIN feed_preferences fp ON fp.user_id=$1`
		where += trialDistribution + recommendationExclusions + `
		AND p.author_id<>$1 AND a.deleted_at IS NULL
		AND NOT EXISTS (SELECT 1 FROM blocks b
		  WHERE (b.blocker_id=$1 AND b.blocked_id IN (p.author_id,c.owner_id))
		     OR (b.blocked_id=$1 AND b.blocker_id IN (p.author_id,c.owner_id)))
		AND NOT EXISTS (SELECT 1 FROM post_videos pv JOIN videos v ON v.id=pv.video_id, unnest(fp.hidden_words) word
		  WHERE pv.post_id=p.id AND v.status='ready' AND video_visible_to($1,v.id) AND strpos(lower(v.title),word)>0)`
	}
	posts, err := s.queryPosts(ctx, selectSQL+` WHERE `+where+` AND p.id<$2
 AND ($7::bigint=0 OR p.author_id=$7)
 AND EXISTS(SELECT 1 FROM post_videos pv JOIN videos v ON v.id=pv.video_id WHERE pv.post_id=p.id AND v.status='ready' AND video_visible_to($1,v.id)
   AND ($4 IN ('all','recommended') OR ($4='saved' AND EXISTS(SELECT 1 FROM saved_videos sv WHERE sv.user_id=$1 AND sv.video_id=v.id))
   OR ($4='subscriptions' AND (EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followee_id=p.author_id) OR EXISTS(SELECT 1 FROM community_members cm WHERE cm.user_id=$1 AND cm.community_id=p.community_id))))
   AND ($5='' OR lower(v.title || ' ' || p.text) LIKE $5))
 AND ($6='' OR EXISTS(SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id WHERE ph.post_id=p.id AND lower(h.tag::text)=$6))
 ORDER BY p.id DESC LIMIT $3`, viewer, before, limit, mode, func() string {
		if q == "" {
			return ""
		}
		return likePattern(q)
	}(), topic, author)
	if err != nil || mode != "recommended" || len(posts) == 0 {
		return posts, err
	}
	return s.rankVideoPage(ctx, viewer, posts, false)
}

func (s *Store) DiscoverCommunities(ctx context.Context, viewer int64) ([]Community, error) {
	rows, err := s.pool.Query(ctx, communitySelect+` WHERE c.hidden_at IS NULL AND c.visibility='open'
 AND NOT EXISTS(SELECT 1 FROM community_members m WHERE m.community_id=c.id AND m.user_id=$1)
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=c.owner_id) OR (b.blocker_id=c.owner_id AND b.blocked_id=$1))
 ORDER BY EXISTS(SELECT 1 FROM feed_preferences fp,unnest(fp.topics) topic WHERE fp.user_id=$1 AND strpos(lower(c.name||' '||c.description),topic)>0) DESC,
 (SELECT count(*) FROM community_members m WHERE m.community_id=c.id) DESC,c.id DESC LIMIT 12`, viewer)
	if err != nil {
		return nil, err
	}
	return scanCommunities(rows)
}
