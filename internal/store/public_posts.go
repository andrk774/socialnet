package store

import "context"

// PublicPostReview describes the owner's published wall posts set to "everyone".
// A private profile can restrict their current reach, but the posts would become
// public again if the profile were reopened.
type PublicPostReview struct {
	Count    int64   `json:"count"`
	Revision string  `json:"revision"`
	Sample   []int64 `json:"sample"`
}

const publicPostSelection = `SELECT id FROM posts
 WHERE author_id=$1 AND community_id IS NULL AND audience='everyone'
 AND hidden_at IS NULL AND deleted_at IS NULL ORDER BY id`

// Bind confirmation to the exact list of IDs, not a count or the newest ID.
// The fingerprint is a concurrency check. Authorization always comes from $1.
const publicPostRevision = `SELECT count(*) AS total,
 encode(sha256(convert_to($1::bigint::text || ':' || COALESCE(string_agg(id::text, ',' ORDER BY id), ''), 'UTF8')), 'hex') AS revision
 FROM selected`

func (s *Store) ReviewPublicPosts(ctx context.Context, owner int64) (PublicPostReview, error) {
	var review PublicPostReview
	err := s.pool.QueryRow(ctx, `WITH selected AS MATERIALIZED (`+publicPostSelection+`), summary AS (`+publicPostRevision+`)
 SELECT total, revision, ARRAY(SELECT id FROM selected ORDER BY id DESC LIMIT 5)
 FROM summary`, owner).Scan(&review.Count, &review.Revision, &review.Sample)
	return review, err
}

func (s *Store) RestrictPublicPosts(ctx context.Context, owner int64, revision string) (int64, error) {
	// Lock in ID order and update only the reviewed rows in the same statement.
	// A new or concurrently changed audience cannot be silently overwritten.
	tag, err := s.pool.Exec(ctx, `WITH selected AS MATERIALIZED (`+publicPostSelection+` FOR UPDATE),
 summary AS (`+publicPostRevision+`)
 UPDATE posts p SET audience='friends'
 FROM selected,summary
 WHERE p.id=selected.id AND p.author_id=$1 AND p.community_id IS NULL
 AND p.audience='everyone' AND p.hidden_at IS NULL AND p.deleted_at IS NULL
 AND summary.revision=$2`, owner, revision)
	return tag.RowsAffected(), err
}
