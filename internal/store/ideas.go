package store

import (
	"context"
	"math"
	"slices"
	"time"
)

// The viewer may be a friend of the video owner. Require a public video
// as well as the normal viewer ACL. Reject mixed private/public videos
// because postSelect would otherwise attach all videos this viewer can see.
// $1 viewer, $2 earliest creation time. Reused by private idea collections.
const IdeasPublicFrom = publicDiscoveryFrom + `
 AND (EXISTS (SELECT FROM post_media pm WHERE pm.post_id=p.id)
      OR EXISTS (SELECT FROM post_videos pv WHERE pv.post_id=p.id))
 AND NOT EXISTS (
   SELECT FROM post_videos pv JOIN videos v ON v.id=pv.video_id
   JOIN users owner ON owner.id=v.owner_id
   WHERE pv.post_id=p.id AND (v.status<>'ready' OR v.audience<>'everyone'
     OR owner.profile_visibility<>'everyone' OR owner.deleted_at IS NOT NULL OR owner.banned_at IS NOT NULL
     OR NOT video_visible_to($1,v.id) OR NOT video_visible_to(0,v.id)
     OR EXISTS (SELECT FROM unnest(fp.hidden_words) word WHERE strpos(lower(v.title),word)>0)))`

// Patterns come exclusively from the fixed topic catalogue. User search
// terms use literal substrings, including % and _.
const ideasFilter = `
 AND p.created_at <= $4
 AND ($5::text='' OR lower(p.text) ~ $5 OR EXISTS (
   SELECT FROM post_videos pv JOIN videos v ON v.id=pv.video_id WHERE pv.post_id=p.id AND lower(v.title) ~ $5))
 AND ($6::text='' OR strpos(lower(p.text),$6)>0 OR EXISTS (
   SELECT FROM post_videos pv JOIN videos v ON v.id=pv.video_id WHERE pv.post_id=p.id AND strpos(lower(v.title),$6)>0))`

type IdeaFilter struct {
	Mode, Pattern, Search string
	At                    time.Time
}

func (f IdeaFilter) since() time.Time {
	if f.Mode == "trending" {
		return f.At.Add(-7 * 24 * time.Hour)
	}
	return time.Unix(0, 0).UTC()
}

// Rank fixed chronological windows rather than resorting each response.
// Keep only pending IDs in the sealed cursor. New activity cannot reorder the
// tail of the current window. No post content or preferences are cached.
const ideaWindow = 96

type IdeaPosition struct {
	Before  int64   `json:"b"`
	Pending []int64 `json:"p,omitempty"`
}

const ideaPersonal = `, recent AS MATERIALIZED (
 SELECT p.author_id,p.community_id,p.id ` + publicDiscoveryFrom + `
 AND EXISTS (SELECT FROM post_likes l WHERE l.post_id=p.id AND l.user_id=$1
   AND l.created_at>=COALESCE(fp.recommendation_reset_at,'-infinity'::timestamptz) AND l.created_at<=$4)
 ORDER BY p.id DESC LIMIT 200
), liked_tags AS (
 SELECT DISTINCT ph.hashtag_id FROM post_hashtags ph JOIN recent r ON r.id=ph.post_id
)`

const ideaAffinity = `(
 CASE WHEN EXISTS (SELECT FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
   WHERE ph.post_id=b.id AND lower(h.tag::text)=ANY(b.topics)) THEN 4 ELSE 0 END
 - CASE WHEN EXISTS (SELECT FROM post_hashtags ph JOIN hashtags h ON h.id=ph.hashtag_id
   WHERE ph.post_id=b.id AND lower(h.tag::text)=ANY(b.reduced_topics)) THEN 8 ELSE 0 END
 + CASE WHEN EXISTS (SELECT FROM post_hashtags ph JOIN liked_tags lt ON lt.hashtag_id=ph.hashtag_id
   WHERE ph.post_id=b.id) THEN 2 ELSE 0 END
 + CASE WHEN EXISTS (SELECT FROM recent r WHERE (b.community_id IS NOT NULL AND r.community_id=b.community_id)
   OR (b.community_id IS NULL AND r.community_id IS NULL AND r.author_id=b.author_id)) THEN 1 ELSE 0 END
 ) DESC, b.id DESC`

func (s *Store) rankIdeaWindow(ctx context.Context, viewer int64, f IdeaFilter, before int64) (IdeaPosition, error) {
	extra := ""
	order := `hashtextextended(b.id::text, ($4::timestamptz AT TIME ZONE 'UTC')::date - DATE '1970-01-01') DESC,b.id DESC`
	switch f.Mode {
	case "personal":
		extra = ideaPersonal
		order = ideaAffinity
	case "trending":
		order = `(b.likes_count::bigint+2*b.comments_count::bigint) DESC,b.id DESC`
	}
	rows, err := s.pool.Query(ctx, `WITH batch AS MATERIALIZED (
 SELECT p.id,p.author_id,p.community_id,p.likes_count,p.comments_count,fp.topics,fp.reduced_topics `+
		IdeasPublicFrom+ideasFilter+` AND p.id<$3 ORDER BY p.id DESC LIMIT $7
 ), ranked AS (SELECT * FROM batch ORDER BY id DESC LIMIT $8)`+extra+
		` SELECT b.id,(SELECT count(*) FROM batch)>$8 FROM ranked b ORDER BY `+order,
		viewer, f.since(), before, f.At, f.Pattern, f.Search, ideaWindow+1, ideaWindow)
	if err != nil {
		return IdeaPosition{}, err
	}
	defer rows.Close()
	var result IdeaPosition
	var more bool
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id, &more); err != nil {
			return IdeaPosition{}, err
		}
		result.Pending = append(result.Pending, id)
	}
	if err := rows.Err(); err != nil {
		return IdeaPosition{}, err
	}
	if more {
		result.Before = slices.Min(result.Pending)
	}
	return result, nil
}

// Re-check visibility, hidden topics, media, blocks and query membership
// together in the same MVCC snapshot as attachment hydration on every request.
func (s *Store) Ideas(ctx context.Context, viewer int64, f IdeaFilter, pos IdeaPosition, limit int) ([]Post, IdeaPosition, error) {
	if pos.Before == 0 && len(pos.Pending) == 0 {
		pos.Before = math.MaxInt64
	}
	if pos.Before != 0 && len(pos.Pending) < limit {
		next, err := s.rankIdeaWindow(ctx, viewer, f, pos.Before)
		if err != nil {
			return nil, IdeaPosition{}, err
		}
		pos.Before = next.Before
		pos.Pending = append(pos.Pending, next.Pending...)
	}
	posts, err := s.queryPosts(ctx, `WITH visible AS MATERIALIZED (
 SELECT p.id `+IdeasPublicFrom+ideasFilter+`
 AND p.id=ANY($3::bigint[]) ORDER BY array_position($3::bigint[],p.id) LIMIT $7)`+
		postSelect+` JOIN visible ON visible.id=p.id ORDER BY array_position($3::bigint[],p.id)`,
		viewer, f.since(), pos.Pending, f.At, f.Pattern, f.Search, limit)
	if err != nil {
		return nil, IdeaPosition{}, err
	}
	if len(posts) == limit {
		last := slices.Index(pos.Pending, posts[len(posts)-1].ID)
		pos.Pending = pos.Pending[last+1:]
	} else {
		pos.Pending = nil
	}
	return posts, pos, nil
}
