package store

import "context"

type FeedPreferences struct {
	OnboardingDone bool     `json:"onboarding_done"`
	Topics         []string `json:"topics"`
	ReducedTopics  []string `json:"reduced_topics"`
	HiddenTopics   []string `json:"hidden_topics"`
	HiddenWords    []string `json:"hidden_words"`
	HiddenAuthors  []int64  `json:"hidden_authors"`
}

func (s *Store) FeedPreferences(ctx context.Context, user int64) (FeedPreferences, error) {
	p := FeedPreferences{}
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(f.topics,'{}'), COALESCE(f.reduced_topics,'{}'), COALESCE(f.hidden_topics,'{}'),
 COALESCE(f.hidden_words,'{}'), COALESCE(f.hidden_authors,'{}'), COALESCE(f.onboarding_done,false) FROM users u
 LEFT JOIN feed_preferences f ON f.user_id=u.id WHERE u.id=$1`, user).
		Scan(&p.Topics, &p.ReducedTopics, &p.HiddenTopics, &p.HiddenWords, &p.HiddenAuthors, &p.OnboardingDone)
	return p, err
}

func (s *Store) SaveFeedPreferences(ctx context.Context, user int64, p FeedPreferences) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO feed_preferences(user_id,topics,hidden_topics,hidden_words,hidden_authors,onboarding_done,reduced_topics)
 VALUES($1,$2,$3,$4,$5,true,COALESCE($6::text[],'{}')) ON CONFLICT(user_id) DO UPDATE SET topics=excluded.topics,
 hidden_topics=excluded.hidden_topics, hidden_words=excluded.hidden_words, hidden_authors=excluded.hidden_authors, onboarding_done=true,
 reduced_topics=COALESCE($6::text[],feed_preferences.reduced_topics)`,
		user, p.Topics, p.HiddenTopics, p.HiddenWords, p.HiddenAuthors, p.ReducedTopics)
	return err
}

// FeedMode applies preferences before pagination and always preserves post visibility.
func (s *Store) FeedMode(ctx context.Context, viewer, before int64, limit int, mode string) ([]Post, error) {
	// The viewer's subscriptions are constant for the entire page. Avoid
	// probing follows, partners and membership for every unrelated post.
	selection := `(p.community_id IS NULL AND (p.author_id=$1 OR p.author_id IN
 (SELECT followee_id FROM follows WHERE follower_id=$1)))
 OR p.community_id IN (SELECT community_id FROM community_members WHERE user_id=$1)
 OR p.id IN (SELECT pp.post_id FROM post_partners pp
 JOIN users u ON u.id=pp.user_id JOIN posts p ON p.id=pp.post_id
 JOIN users a ON a.id=p.author_id
 WHERE pp.post_id < $2 AND (pp.user_id=$1 OR pp.user_id IN
 (SELECT followee_id FROM follows WHERE follower_id=$1)) AND ` + partnerVisible + `)`
	switch mode {
	case "clips":
		selection = `EXISTS(SELECT 1 FROM post_videos pv JOIN videos v ON v.id=pv.video_id
 WHERE pv.post_id=p.id AND v.status='ready' AND v.duration_sec BETWEEN 1 AND 180 AND video_visible_to($1,v.id))`
	case "friends":
		selection = `p.community_id IS NULL AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followee_id=p.author_id)
 AND EXISTS(SELECT 1 FROM follows f WHERE f.followee_id=$1 AND f.follower_id=p.author_id)`
	case "communities":
		selection = `EXISTS(SELECT 1 FROM community_members m WHERE m.user_id=$1 AND m.community_id=p.community_id)`
	case "interests":
		selection = `(cardinality(COALESCE(fp.topics,'{}'))=0 OR EXISTS(SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
 WHERE ph.post_id=p.id AND lower(h.tag::text)=ANY(COALESCE(fp.topics,'{}'))))`
	}
	// Select a page of IDs before building any attachment/engagement JSON.
	// Both phases share a single MVCC snapshot, including permission checks.
	return s.queryPosts(ctx, `WITH page AS MATERIALIZED (
 SELECT p.id FROM posts p JOIN users a ON a.id=p.author_id
 LEFT JOIN communities c ON c.id=p.community_id
 LEFT JOIN feed_preferences fp ON fp.user_id=$1
 WHERE p.id<$2 AND (`+selection+`) AND `+postVisible+trialDistribution+`
 AND NOT (p.author_id=ANY(COALESCE(fp.hidden_authors,'{}')))
 AND NOT EXISTS(SELECT 1 FROM unnest(fp.hidden_words) word WHERE strpos(lower(p.text),word)>0)
 AND NOT EXISTS(SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
 WHERE ph.post_id=p.id AND lower(h.tag::text)=ANY(COALESCE(fp.hidden_topics,'{}')))
 ORDER BY p.id DESC LIMIT $3)
 `+postSelect+` JOIN page ON page.id=p.id ORDER BY p.id DESC`, viewer, before, limit)
}

// RankClips reorders only a visible page after its next cursor is fixed.
func (s *Store) RankClips(ctx context.Context, viewer int64, posts []Post) ([]Post, error) {
	if len(posts) < 2 {
		return posts, nil
	}
	return s.rankVideoPage(ctx, viewer, posts, true)
}

// ClipsFeed applies scope, search and visibility before the cursor/limit so sparse
// subscriptions and private posts cannot produce misleading empty pages.
func (s *Store) ClipsFeed(ctx context.Context, viewer, before int64, limit int, mode, q string) ([]Post, error) {
	pattern := ""
	if q != "" {
		pattern = likePattern(q)
	}
	return s.queryPosts(ctx, postSelect+` LEFT JOIN feed_preferences fp ON fp.user_id=$1
 WHERE p.id<$2 AND `+postVisible+trialDistribution+`
 AND ($4='all' OR ($4='mine' AND p.author_id=$1 AND p.community_id IS NULL)
 OR ($4='friends' AND p.community_id IS NULL
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=$1 AND followee_id=p.author_id)
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=p.author_id AND followee_id=$1))
 OR ($4='subscriptions' AND ((p.community_id IS NULL AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followee_id=p.author_id))
 OR EXISTS(SELECT 1 FROM community_members m WHERE m.user_id=$1 AND m.community_id=p.community_id))))
 AND EXISTS(SELECT 1 FROM post_videos pv JOIN videos v ON v.id=pv.video_id
 WHERE pv.post_id=p.id AND v.status='ready' AND v.duration_sec BETWEEN 1 AND 180
 AND video_visible_to($1,v.id) AND ($5='' OR lower(v.title || ' ' || p.text) LIKE $5))
 AND ($4='mine' OR (NOT (p.author_id=ANY(COALESCE(fp.hidden_authors,'{}')))
 AND NOT EXISTS(SELECT 1 FROM unnest(fp.hidden_words) word WHERE strpos(lower(p.text),word)>0)
 AND NOT EXISTS(SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
 WHERE ph.post_id=p.id AND lower(h.tag::text)=ANY(COALESCE(fp.hidden_topics,'{}')))))
 ORDER BY p.id DESC LIMIT $3`, viewer, before, limit, mode, pattern)
}

// Reset only recommendation signals. The posts, votes, bookmarks, analytics
// and explicit author, word and topic filters remain untouched.
func (s *Store) ResetFeedRecommendations(ctx context.Context, user int64) error {
	_, err := s.pool.Exec(ctx, `WITH reset AS (
 INSERT INTO feed_preferences(user_id,recommendation_reset_at)
 VALUES($1,now()) ON CONFLICT(user_id) DO UPDATE SET
 topics='{}', reduced_topics='{}', recommendation_reset_at=now()
 RETURNING user_id)
 DELETE FROM feed_hidden_posts WHERE user_id IN (SELECT user_id FROM reset)`, user)
	return err
}
