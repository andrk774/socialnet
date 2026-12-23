package store

import (
	"context"
	"github.com/jackc/pgx/v5"
	"time"
)

type PopularPreview struct {
	ID        int64  `json:"id"`
	Title     string `json:"title"`
	Reactions int    `json:"reactions"`
	Comments  int    `json:"comments"`
}
type AuthorPreview struct {
	Username string `json:"username"`
	Name     string `json:"name"`
	Posts    int    `json:"posts"`
}
type FeedDiscovery struct {
	Popular []PopularPreview `json:"popular"`
	Authors []AuthorPreview  `json:"authors"`
}

// Apply the digest's visibility, exclusion and blocking rules to both lists.
func (s *Store) FeedDiscovery(ctx context.Context, viewer int64) (FeedDiscovery, error) {
	var out FeedDiscovery
	now := time.Now()
	rows, err := s.pool.Query(ctx, `SELECT p.id,coalesce(nullif(left(btrim(p.text),110),''),'Публикация с вложением'),p.likes_count,p.comments_count`+publicDiscoveryFrom+`
 ORDER BY p.likes_count+p.comments_count DESC,p.id DESC LIMIT 3`, viewer, now.Add(-7*24*time.Hour))
	if err != nil {
		return out, err
	}
	out.Popular, err = pgx.CollectRows(rows, pgx.RowToStructByPos[PopularPreview])
	if err != nil {
		return out, err
	}
	rows, err = s.pool.Query(ctx, `SELECT a.username,trim(concat_ws(' ',a.first_name,a.last_name)),count(*)`+publicDiscoveryFrom+`
 AND a.searchable AND p.community_id IS NULL
 AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followee_id=a.id)
 GROUP BY a.id ORDER BY
 bool_or(EXISTS (SELECT 1 FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
 WHERE ph.post_id=p.id AND lower(h.tag::text)=ANY(COALESCE(fp.topics,'{}')))) DESC,
 sum(p.likes_count+p.comments_count) DESC,max(p.id) DESC LIMIT 3`, viewer, now.Add(-30*24*time.Hour))
	if err != nil {
		return out, err
	}
	out.Authors, err = pgx.CollectRows(rows, pgx.RowToStructByPos[AuthorPreview])
	return out, err
}

const publicDiscoveryFrom = `
 FROM posts p JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 LEFT JOIN feed_preferences fp ON fp.user_id=$1
 WHERE p.created_at>=$2 AND p.author_id<>$1 AND a.deleted_at IS NULL
   AND p.audience='everyone' AND a.profile_visibility='everyone'
   AND (c.id IS NULL OR c.visibility='open')
   AND NOT EXISTS (SELECT 1 FROM blocks b
       WHERE (b.blocker_id=$1 AND b.blocked_id IN (p.author_id,c.owner_id))
          OR (b.blocked_id=$1 AND b.blocker_id IN (p.author_id,c.owner_id)))
   AND ` + postVisible + trialDistribution + recommendationExclusions
