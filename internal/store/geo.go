package store

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strings"
	"time"
	"unicode/utf8"
)

type ContentLocation struct {
	Lat  float64 `json:"lat"`
	Lon  float64 `json:"lon"`
	Name string  `json:"name"`
}

func (l *ContentLocation) UnmarshalJSON(data []byte) error {
	var value struct {
		Lat  *float64 `json:"lat"`
		Lon  *float64 `json:"lon"`
		Name string   `json:"name"`
	}
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	if value.Lat == nil || value.Lon == nil {
		return errors.New("location requires latitude and longitude")
	}
	l.Lat, l.Lon, l.Name = *value.Lat, *value.Lon, value.Name
	return nil
}

func (l *ContentLocation) Valid() bool {
	if l == nil {
		return true
	}
	l.Name = strings.TrimSpace(l.Name)
	return !math.IsNaN(l.Lat) && !math.IsNaN(l.Lon) && !math.IsInf(l.Lat, 0) && !math.IsInf(l.Lon, 0) &&
		l.Lat >= -90 && l.Lat <= 90 && l.Lon >= -180 && l.Lon <= 180 && utf8.RuneCountInString(l.Name) <= 160
}

type GeoQuery struct {
	Lat, Lon, Radius float64
	From, Until      *time.Time // inclusive start, exclusive end
	Kind, Text, Sort string
	Offset           int
}
type GeoHit struct {
	Kind      string          `json:"kind"`
	ID        string          `json:"id"`
	PostID    *int64          `json:"post_id,omitempty"`
	Author    UserCard        `json:"author"`
	Text      string          `json:"text"`
	Location  ContentLocation `json:"location"`
	CreatedAt time.Time       `json:"created_at"`
	Distance  float64         `json:"distance_m"`
	Photo     *Photo          `json:"photo,omitempty"`
}

func (s *Store) SetPhotoLocation(ctx context.Context, owner int64, id string, location *ContentLocation) error {
	tag, err := s.pool.Exec(ctx, `UPDATE media SET location=$3 WHERE id=$1::uuid AND owner_id=$2 AND NOT is_sticker AND upload_purpose<>'message'`, id, owner, location)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
func (s *Store) SetPostLocation(ctx context.Context, owner, id int64, location *ContentLocation) error {
	tag, err := s.pool.Exec(ctx, `UPDATE posts SET location=$3 WHERE id=$1 AND author_id=$2 AND deleted_at IS NULL AND hidden_at IS NULL`, id, owner, location)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// The shared postVisible predicate is applied BEFORE radius, pagination and
// aggregation. A private gallery location never leaks through a public post:
// photos in posts inherit only that post's explicitly published location.
func (s *Store) SearchGeo(ctx context.Context, viewer int64, q GeoQuery) ([]GeoHit, error) {
	rows, err := s.pool.Query(ctx, `WITH visible_posts AS (
 SELECT p.id,p.author_id,p.text,p.location,p.created_at FROM posts p
 JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 WHERE `+postVisible+` AND a.deleted_at IS NULL AND p.location IS NOT NULL
 AND (p.location->>'lat')::float8 BETWEEN $2-$4/111000.0 AND $2+$4/111000.0
 AND ($5::timestamptz IS NULL OR p.created_at >= $5) AND ($6::timestamptz IS NULL OR p.created_at < $6)
 ), candidates AS (
 SELECT 'post' AS kind,p.id::text AS id,p.id AS post_id,p.author_id,p.text,p.location,p.created_at,NULL::text AS photo_id
 FROM visible_posts p WHERE $7 IN ('all','posts')
 UNION ALL
 SELECT 'photo',m.id::text,p.id,p.author_id,p.text,p.location,p.created_at,m.id::text
 FROM visible_posts p JOIN post_media pm ON pm.post_id=p.id JOIN media m ON m.id=pm.media_id
 WHERE $7 IN ('all','photos') AND NOT m.is_sticker AND NOT m.archived AND m.upload_purpose<>'message'
 UNION ALL
 SELECT 'photo',m.id::text,NULL::bigint,m.owner_id,m.description,m.location,m.created_at,m.id::text
 FROM media m JOIN users a ON a.id=m.owner_id WHERE $7 IN ('all','photos') AND m.owner_id=$1
 AND a.banned_at IS NULL AND a.deleted_at IS NULL AND m.location IS NOT NULL
 AND NOT m.is_sticker AND NOT m.archived AND m.upload_purpose<>'message'
 AND (m.location->>'lat')::float8 BETWEEN $2-$4/111000.0 AND $2+$4/111000.0
 AND ($5::timestamptz IS NULL OR m.created_at >= $5) AND ($6::timestamptz IS NULL OR m.created_at < $6)
 ), distances AS (
 SELECT *, 6371008.8*2*asin(sqrt(LEAST(1.0,GREATEST(0.0,
  power(sin(radians((location->>'lat')::float8-$2)/2),2)
  +cos(radians($2))*cos(radians((location->>'lat')::float8))*power(sin(radians((location->>'lon')::float8-$3)/2),2)
 )))) AS distance FROM candidates
 WHERE $8='' OR strpos(lower(text||' '||COALESCE(location->>'name','')),lower($8))>0
 ), unique_hits AS (
 SELECT DISTINCT ON (kind,id) * FROM distances WHERE distance <= $4
 ORDER BY kind,id,created_at DESC,post_id DESC NULLS LAST
 ) SELECT h.kind,h.id,h.post_id,a.id,a.username,a.first_name,a.last_name,a.avatar_media_id::text,
 h.text,h.location,h.created_at,h.distance,h.photo_id FROM unique_hits h JOIN users a ON a.id=h.author_id
 ORDER BY CASE WHEN $9='distance' THEN h.distance END ASC,h.created_at DESC,h.kind,h.id
 LIMIT 31 OFFSET $10`, viewer, q.Lat, q.Lon, q.Radius, q.From, q.Until, q.Kind, q.Text, q.Sort, q.Offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []GeoHit{}
	for rows.Next() {
		var hit GeoHit
		var avatar, photo *string
		if err := rows.Scan(&hit.Kind, &hit.ID, &hit.PostID, &hit.Author.ID, &hit.Author.Username, &hit.Author.FirstName, &hit.Author.LastName, &avatar, &hit.Text, &hit.Location, &hit.CreatedAt, &hit.Distance, &photo); err != nil {
			return nil, err
		}
		hit.Author.AvatarURL = MediaURL(avatar, "thumb")
		if photo != nil {
			hit.Photo = &Photo{ID: *photo, URL: *MediaURL(photo, "full"), ThumbURL: *MediaURL(photo, "thumb")}
		}
		out = append(out, hit)
	}
	return out, rows.Err()
}
