package store

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"math"
	"sort"
	"strconv"
	"time"
)

const recommendationExclusions = ` AND NOT (p.author_id=ANY(COALESCE(fp.hidden_authors,'{}')))
 AND NOT EXISTS(SELECT 1 FROM unnest(fp.hidden_words) word WHERE strpos(lower(p.text),word)>0)
 AND NOT EXISTS(SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
 WHERE ph.post_id=p.id AND lower(h.tag::text)=ANY(COALESCE(fp.hidden_topics,'{}')))
 AND NOT EXISTS(SELECT 1 FROM feed_hidden_posts fh WHERE fh.user_id=$1 AND fh.post_id=p.id)
`

const feedLearningStart = `COALESCE((SELECT recommendation_reset_at FROM feed_preferences WHERE user_id=$1), '-infinity'::timestamptz)`

type recommendationSignal struct {
	reduced, priorLike, priorBookmark bool
	topics, likedTopics               int
	tags                              []int64
	learned                           float64
	familiar, seen                    bool
}

// Recommend within a chronological page. The cursor is the minimum ID in the
// entire page, so changing personal scores cannot skip or repeat older records.
// Every candidate passes the same visibility and explicit exclusions as FeedMode.
func (s *Store) RecommendedFeed(ctx context.Context, viewer, before int64, limit int) ([]Post, error) {
	posts, err := s.queryPosts(ctx, postSelect+` LEFT JOIN feed_preferences fp ON fp.user_id=$1
 WHERE p.id<$2 AND p.author_id<>$1 AND `+postVisible+trialDistribution+recommendationExclusions+` ORDER BY p.id DESC LIMIT $3`, viewer, before, limit)
	if err != nil || len(posts) == 0 {
		return posts, err
	}
	ids := make([]int64, len(posts))
	for i := range posts {
		ids[i] = posts[i].ID
	}
	rows, err := s.pool.Query(ctx, `WITH recent_likes AS MATERIALIZED (
 SELECT p.id,p.author_id,p.community_id FROM post_likes l JOIN posts p ON p.id=l.post_id
 JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 WHERE l.user_id=$1 AND l.created_at >= `+feedLearningStart+` AND `+postVisible+` AND NOT EXISTS(SELECT FROM feed_hidden_posts fh WHERE fh.user_id=$1 AND fh.post_id=p.id) ORDER BY l.post_id DESC LIMIT 200
 ), liked_tags AS (SELECT DISTINCT ph.hashtag_id FROM post_hashtags ph JOIN recent_likes l ON l.id=ph.post_id)
 SELECT p.id,rp.mode,rp.rollout,
 (SELECT count(*) FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
 WHERE ph.post_id=p.id AND lower(h.tag::text)=ANY(COALESCE(fp.topics,'{}'))),
 (SELECT count(*) FROM post_hashtags ph JOIN liked_tags lt ON lt.hashtag_id=ph.hashtag_id WHERE ph.post_id=p.id),
 EXISTS(SELECT 1 FROM recent_likes l WHERE
 (p.community_id IS NOT NULL AND l.community_id=p.community_id) OR
 (p.community_id IS NULL AND l.community_id IS NULL AND l.author_id=p.author_id)),
 EXISTS(SELECT 1 FROM post_views v WHERE v.post_id=p.id AND v.user_id=$1 AND v.viewed_at >= `+feedLearningStart+`),
 EXISTS(SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
 WHERE ph.post_id=p.id AND lower(h.tag::text)=ANY(fp.reduced_topics)),
 fp.recommendation_reset_at IS NOT NULL AND EXISTS(SELECT 1 FROM post_likes l WHERE l.user_id=$1 AND l.post_id=p.id AND l.created_at < fp.recommendation_reset_at),
 fp.recommendation_reset_at IS NOT NULL AND EXISTS(SELECT 1 FROM bookmarks b WHERE b.user_id=$1 AND b.kind='post' AND b.target=p.id::text AND b.created_at < fp.recommendation_reset_at),
 ARRAY(SELECT hashtag_id FROM post_hashtags WHERE post_id=p.id ORDER BY hashtag_id LIMIT 24)
 FROM posts p CROSS JOIN recommendation_policy rp LEFT JOIN feed_preferences fp ON fp.user_id=$1 WHERE p.id=ANY($2)`, viewer, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	signals := map[int64]recommendationSignal{}
	var mode string
	var rollout int
	for rows.Next() {
		var id int64
		var v recommendationSignal
		if err = rows.Scan(&id, &mode, &rollout, &v.topics, &v.likedTopics, &v.familiar, &v.seen, &v.reduced, &v.priorLike, &v.priorBookmark, &v.tags); err != nil {
			return nil, err
		}
		signals[id] = v
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	// Apply the experiment only after visibility and paging. If a candidate
	// concurrently disappeared the query can be empty; retain the default.
	penalty := 3
	if recommendationBucket(viewer) < rollout {
		switch mode {
		case "recent":
			for i := range posts {
				posts[i].RecommendationReason = "Сначала свежие"
			}
			return posts, nil
		case "diverse":
			penalty = 12
		}
	}
	model, err := s.viewerFeedModel(ctx, viewer)
	if err != nil {
		return nil, err
	}
	for _, p := range posts {
		v := signals[p.ID]
		v.learned = model.logit(postSource(p), v.tags)
		signals[p.ID] = v
	}
	return s.rankRecommendedPosts(ctx, viewer, posts, signals, time.Now(), penalty)
}

// Expanding an experiment must not move previous participants out of it.
func recommendationBucket(viewer int64) int {
	sum := sha256.Sum256([]byte("socialnet/feed/v1/" + strconv.FormatInt(viewer, 10)))
	return int(binary.BigEndian.Uint32(sum[:4]) % 100)
}

func (s *Store) rankRecommendedPosts(ctx context.Context, viewer int64, posts []Post, signals map[int64]recommendationSignal, now time.Time, penalty int) ([]Post, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	scores := make(map[int64]float64, len(posts))
	for i := range posts {
		p := &posts[i]
		s := signals[p.ID]
		ageHours := math.Max(0, now.Sub(p.CreatedAt).Hours())
		score := 3/(1+ageHours/72) + math.Min(3, math.Log1p(float64(max(0, p.LikesCount)+max(0, p.CommentsCount))))
		score += float64(min(s.topics, 3)*6 + min(s.likedTopics, 3)*4)
		if s.familiar {
			score += 5
		}
		if s.seen {
			score -= 8
		}
		if s.reduced {
			score -= 9
			p.RecommendationFactors = append(p.RecommendationFactors, "reduced_topic")
		}
		if p.LikedByMe && !s.priorLike {
			score -= 4
		}
		if p.Bookmarked && !s.priorBookmark {
			score -= 3
		}
		switch {
		case s.reduced:
			p.RecommendationReason = "Тема с пониженным приоритетом"
		case s.topics > 0:
			p.RecommendationReason = "По вашим интересам"
		case s.likedTopics > 0 || s.familiar:
			p.RecommendationReason = "Похоже на понравившееся"
		default:
			p.RecommendationReason = "Новое и популярное"
		}
		// Bound the learned contribution below an explicit topic or view penalty.
		score += 3 * math.Tanh(s.learned)
		if s.familiar {
			p.RecommendationFactors = append(p.RecommendationFactors, "source")
		}
		if s.likedTopics > 0 {
			p.RecommendationFactors = append(p.RecommendationFactors, "similar_tags")
		}
		if s.learned > .001 {
			p.RecommendationFactors = append(p.RecommendationFactors, "learned_up")
		}
		if s.learned < -.001 {
			p.RecommendationFactors = append(p.RecommendationFactors, "learned_down")
		}
		if s.seen {
			p.RecommendationFactors = append(p.RecommendationFactors, "seen")
		}
		scores[p.ID] = score
	}
	// Soft source diversity keeps one prolific author/community from filling a page.
	if s.pilot != nil {
		ordered, err := s.pilot.order(ctx, viewer, posts, scores, penalty)
		if err != nil || ordered != nil {
			return ordered, err
		}
	}
	sources := map[int64]int{}
	for i := range posts {
		sort.SliceStable(posts[i:], func(a, b int) bool {
			x, y := posts[i+a], posts[i+b]
			sx, sy := scores[x.ID]-float64(penalty*sources[postSource(x)]), scores[y.ID]-float64(penalty*sources[postSource(y)])
			if sx == sy {
				return x.ID > y.ID
			}
			return sx > sy
		})
		sources[postSource(posts[i])]++
	}
	return posts, nil
}

func postSource(p Post) int64 {
	if p.Community != nil {
		return -p.Community.ID
	}
	return p.Author.ID
}

func (s *Store) HideRecommendedPost(ctx context.Context, user, post int64, hidden bool) error {
	if hidden {
		_, err := s.pool.Exec(ctx, `INSERT INTO feed_hidden_posts(user_id,post_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, user, post)
		return err
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM feed_hidden_posts WHERE user_id=$1 AND post_id=$2`, user, post)
	return err
}
