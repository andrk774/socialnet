package store

import (
	"context"
	"github.com/jackc/pgx/v5"
)

// The synthetic viewer 0 has no identity, group membership or named exceptions.
// This CTE shadows follows only for this query. Never modify real friendships.
const previewRelations = `WITH follows(follower_id, followee_id) AS (
 SELECT 0::bigint,$2::bigint WHERE $3::text IN ('friend','subscriber')
 UNION ALL SELECT $2::bigint,0::bigint WHERE $3::text='friend'
) `

type PreviewCard struct {
	ID   int64  `json:"id"`
	Kind string `json:"kind"`
	Text string `json:"text"`
}

func (s *Store) PreviewWall(ctx context.Context, owner int64, role string, before int64) ([]PreviewCard, error) {
	rows, err := s.pool.Query(ctx, previewRelations+`
 SELECT p.id,'post',left(p.text,300)
 FROM posts p JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 WHERE p.author_id=$2 AND p.community_id IS NULL AND ($4::bigint=0 OR p.id<$4)
 AND `+postVisible+` ORDER BY p.id DESC LIMIT 51`, int64(0), owner, role, before)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[PreviewCard])
}

// No URLs to private attachments, full post records, or access grants in a preview.
// Evaluate posts against the same predicate as the wall and search, including
// third-party authors who are not friends of the generic viewer.
func (s *Store) PreviewCollection(ctx context.Context, owner int64, role string, cid int64) ([]PreviewCard, error) {
	rows, err := s.pool.Query(ctx, previewRelations+`
 SELECT i.id,i.kind, CASE i.kind
 WHEN 'post' THEN left(p.text,300) WHEN 'link' THEN i.target
 WHEN 'video' THEN v.title ELSE 'Фотография' END
 FROM collection_items i JOIN collections k ON k.id=i.collection_id
 LEFT JOIN posts p ON i.kind='post' AND p.id=CASE WHEN i.kind='post' THEN i.target::bigint END
 LEFT JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 LEFT JOIN videos v ON v.id=CASE WHEN i.kind='video' THEN i.target::uuid END
 LEFT JOIN users vu ON vu.id=v.owner_id
 WHERE k.owner_id=$2 AND k.visibility='public' AND k.id=$4 AND (
 i.kind='link'
 OR (i.kind='post' AND p.id IS NOT NULL AND `+postVisible+`)
 OR (i.kind='video' AND (video_visible_to($1,v.id) OR
 ($3='friend' AND v.owner_id=$2 AND v.status='ready' AND vu.banned_at IS NULL
 AND v.audience IN ('everyone','friends') AND vu.profile_visibility IN ('everyone','friends')
 AND NOT EXISTS (SELECT 1 FROM post_videos pv JOIN posts p ON p.id=pv.post_id
 JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 WHERE pv.video_id=v.id AND pv.studio_guard AND NOT (`+postVisible+`))
 AND (NOT EXISTS(SELECT 1 FROM stories WHERE video_id=v.id) OR EXISTS(
 SELECT 1 FROM stories st LEFT JOIN story_preferences sp ON sp.user_id=st.author_id
 WHERE st.video_id=v.id AND st.expires_at>now() AND (story_audience_allows($1,st.author_id)
 OR (st.author_id=$2 AND sp.audience='friends')))))))
 OR (i.kind='photo' AND EXISTS (SELECT 1 FROM media m WHERE m.id=CASE WHEN i.kind='photo' THEN i.target::uuid END AND (
 EXISTS (SELECT 1 FROM users a WHERE a.avatar_media_id=m.id AND `+authorVisible+`)
 OR EXISTS (SELECT 1 FROM profile_covers pc JOIN users a ON a.id=pc.user_id WHERE pc.media_id=m.id AND `+authorVisible+`)
 OR EXISTS (SELECT 1 FROM post_media pm JOIN posts p ON p.id=pm.post_id JOIN users a ON a.id=p.author_id
 LEFT JOIN communities c ON c.id=p.community_id WHERE pm.media_id=m.id AND `+postVisible+`)
 )))
 ) ORDER BY i.id DESC LIMIT 200`, int64(0), owner, role, cid)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[PreviewCard])
}
