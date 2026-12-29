package store

import "context"

type FriendSuggestion struct {
	UserCard
	MutualCount int `json:"mutual_count"`
}

// The API and the digest use exactly the same public edges and block checks.
// A private list must not be revealed through a mutual-friend count.
func (s *Store) FriendSuggestions(ctx context.Context, me int64) ([]FriendSuggestion, error) {
	rows, err := s.pool.Query(ctx, `
 WITH mine AS (
  SELECT a.followee_id id FROM follows a JOIN follows b ON b.follower_id=a.followee_id AND b.followee_id=a.follower_id
  JOIN users m ON m.id=a.followee_id
  WHERE a.follower_id=$1 AND m.banned_at IS NULL AND m.deleted_at IS NULL AND m.profile_visibility='everyone' AND m.friends_visibility='everyone'
  AND NOT EXISTS(SELECT 1 FROM blocks x WHERE (x.blocker_id=$1 AND x.blocked_id=m.id) OR (x.blocker_id=m.id AND x.blocked_id=$1))
 )
 SELECT u.id,u.username,u.first_name,u.last_name,u.avatar_media_id::text,count(DISTINCT m.id)
 FROM mine m JOIN follows a ON a.follower_id=m.id JOIN follows b ON b.follower_id=a.followee_id AND b.followee_id=m.id JOIN users u ON u.id=a.followee_id
 WHERE u.id<>$1 AND NOT `+KnownMinorSQL+` AND u.banned_at IS NULL AND u.deleted_at IS NULL AND u.searchable AND u.profile_visibility='everyone' AND u.friends_visibility='everyone'
 AND NOT EXISTS(SELECT 1 FROM follows x WHERE (x.follower_id=$1 AND x.followee_id=u.id) OR (x.follower_id=u.id AND x.followee_id=$1))
 AND NOT EXISTS(SELECT 1 FROM blocks x WHERE (x.blocker_id=$1 AND x.blocked_id=u.id) OR (x.blocker_id=u.id AND x.blocked_id=$1))
 GROUP BY u.id ORDER BY count(DISTINCT m.id) DESC,u.id LIMIT 20`, me)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []FriendSuggestion{}
	for rows.Next() {
		var v FriendSuggestion
		var avatar *string
		if err = rows.Scan(&v.ID, &v.Username, &v.FirstName, &v.LastName, &avatar, &v.MutualCount); err != nil {
			return nil, err
		}
		v.AvatarURL = MediaURL(avatar, "thumb")
		out = append(out, v)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}

	return out, nil
}
