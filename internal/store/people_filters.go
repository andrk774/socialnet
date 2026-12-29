package store

import "context"

// PeopleFilter uses only profile information visible to the requesting user.
// Private account birthdays and dating profiles are deliberately not searched.
type PeopleFilter struct {
	City, Gender, Work, Education, School, SchoolCity, GraduationYear, Family, Username string
	AgeFrom, AgeTo                                                                      int
	WithPhoto, FriendsOnly                                                              bool
	After                                                                               int64
}

func (f PeopleFilter) Active() bool {
	return f.City != "" || f.Gender != "" || f.Work != "" || f.Education != "" || f.School != "" || f.SchoolCity != "" || f.GraduationYear != "" || f.Family != "" || f.Username != "" || f.AgeFrom != 0 || f.AgeTo != 0 || f.WithPhoto || f.FriendsOnly
}

func (s *Store) SearchPeople(ctx context.Context, viewer int64, q string, limit int, f PeopleFilter) ([]UserCard, error) {
	return s.scanCards(ctx, `
	WITH people AS (
	 SELECT u.*, EXISTS(SELECT 1 FROM follows a JOIN follows b ON b.follower_id=a.followee_id AND b.followee_id=a.follower_id WHERE a.follower_id=$1 AND a.followee_id=u.id) AS is_friend
	 FROM users u
	 WHERE u.banned_at IS NULL AND u.deleted_at IS NULL AND u.id>$4
	 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=u.id AND b.blocked_id=$1) OR (b.blocker_id=$1 AND b.blocked_id=u.id))
	), visible_sections AS (
	 SELECT p.* FROM user_profile_sections p JOIN people u ON u.id=p.user_id
	 WHERE (u.id=$1 OR u.profile_visibility='everyone' OR (u.profile_visibility='friends' AND u.is_friend))
	 AND (u.id=$1 OR p.visibility='everyone' OR (p.visibility='friends' AND u.is_friend))
	)
	SELECT `+cardCols+` FROM people u
	WHERE (CASE WHEN $5 THEN u.is_friend ELSE u.searchable OR u.id=$1 END)
	AND (u.id=$1 OR u.is_friend OR NOT `+KnownMinorSQL+`)
	AND lower(u.username::text || ' ' || u.first_name || ' ' || u.last_name) LIKE $2
	AND lower(u.username::text) LIKE $6
	AND (NOT $7 OR u.avatar_media_id IS NOT NULL)
	AND ($8='' OR ((u.id=$1 OR u.profile_visibility='everyone' OR (u.profile_visibility='friends' AND u.is_friend)) AND (lower(u.city) LIKE $9 OR EXISTS(SELECT 1 FROM visible_sections p WHERE p.user_id=u.id AND p.section='contacts' AND lower(p.fields->>'city') LIKE $9))))
	AND ($10='' OR EXISTS(SELECT 1 FROM visible_sections p WHERE p.user_id=u.id AND p.section='profile' AND p.fields->>'gender'=$10))
	AND (($11=0 AND $12=0) OR EXISTS(SELECT 1 FROM visible_sections p WHERE p.user_id=u.id AND p.section='profile'
	 AND CASE WHEN p.fields->>'birth_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
	 AND pg_input_is_valid(p.fields->>'birth_date','date') THEN
	 ($11=0 OR date_part('year',age(CURRENT_DATE,(p.fields->>'birth_date')::date)) >= $11)
	 AND ($12=0 OR date_part('year',age(CURRENT_DATE,(p.fields->>'birth_date')::date)) <= $12) ELSE false END))
	AND ($13='' OR EXISTS(SELECT 1 FROM visible_sections p CROSS JOIN LATERAL jsonb_array_elements(p.items) item WHERE p.user_id=u.id AND p.section='career' AND lower(item->>'name') LIKE $14))
	AND (($15='' AND $16='' AND $18='' AND $20='') OR EXISTS(SELECT 1 FROM visible_sections p CROSS JOIN LATERAL jsonb_array_elements(p.items) item WHERE p.user_id=u.id AND p.section='education'
	 AND ($15='' OR item->>'kind'=$15) AND ($16='' OR lower(item->>'name') LIKE $17)
	 AND ($18='' OR lower(item->>'city') LIKE $19) AND ($20='' OR item->>'graduation_year'=$20)))
	AND ($21='' OR EXISTS(SELECT 1 FROM visible_sections p WHERE p.user_id=u.id AND p.section='profile' AND p.fields->>'family_status'=$21))
	ORDER BY u.id LIMIT $3`, viewer, likePattern(q), limit, f.After, f.FriendsOnly,
		likePattern(f.Username), f.WithPhoto, f.City, likePattern(f.City), f.Gender, f.AgeFrom, f.AgeTo,
		f.Work, likePattern(f.Work), f.Education, f.School, likePattern(f.School), f.SchoolCity, likePattern(f.SchoolCity), f.GraduationYear, f.Family)
}
