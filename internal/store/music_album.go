package store

import "context"

// Album titles are local to the uploader, even if another account uses the same artist credit.
func (s *Store) AlbumTracks(ctx context.Context, viewer, uploader int64, album string) ([]Track, error) {
	return s.queryTracks(ctx, false, trackSelect+`
    FROM tracks t JOIN track_releases a ON a.track_id=t.id
    WHERE t.uploader_id=$2 AND a.album=$3 AND a.album<>'' AND t.removed_at IS NULL
    ORDER BY NULLIF(a.position,0) NULLS LAST,t.created_at,t.id LIMIT 500`, viewer, uploader, album)
}
