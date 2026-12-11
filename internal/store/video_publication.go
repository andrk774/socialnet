package store

import "context"

// Only a publication visible to the current viewer can supply video comments.
func (s *Store) VideoPublication(ctx context.Context, viewer int64, id string) (*Post, error) {
	posts, err := s.queryPosts(ctx, postSelect+` WHERE `+postVisible+` AND EXISTS(SELECT 1 FROM post_videos pv WHERE pv.post_id=p.id AND pv.video_id=$2::uuid) ORDER BY p.id ASC LIMIT 1`, viewer, id)
	if err != nil {
		return nil, err
	}
	if len(posts) == 0 {
		return nil, nil
	}
	return &posts[0], nil
}
