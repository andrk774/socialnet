package store

import (
	"context"
	"encoding/json"
	"time"
)

// MusicStats counts distinct listening days, not plays. The history has at
// most one entry per listener, track and UTC date. Only include available
// tracks in the listener's rankings, totals and list of selectable years.
func (s *Store) MusicStats(ctx context.Context, userID int64, period string, year int, start, end, today time.Time) (json.RawMessage, error) {
	var out json.RawMessage
	err := s.pool.QueryRow(ctx, `
WITH history AS MATERIALIZED (
    SELECT x.day, x.track_id
    FROM track_listens x
    JOIN tracks t ON t.id = x.track_id AND t.removed_at IS NULL
    WHERE x.user_id = $1 AND x.day BETWEEN DATE '2000-01-01' AND $2::date
      AND NOT EXISTS (
          SELECT 1 FROM music_track_preferences p
          WHERE p.user_id = x.user_id AND p.track_id = x.track_id AND p.hidden
      )
), entries AS MATERIALIZED (
    SELECT h.day, h.track_id, btrim(t.artist) AS artist
    FROM history h JOIN tracks t ON t.id = h.track_id
    WHERE h.day BETWEEN $3::date AND $4::date
), top_tracks AS (
    SELECT track_id, count(*) AS days
    FROM entries GROUP BY track_id
    ORDER BY days DESC, track_id LIMIT 10
), top_artists AS (
    SELECT min(artist) AS artist, count(DISTINCT day) AS days
    FROM entries WHERE artist <> ''
    GROUP BY lower(artist) ORDER BY days DESC, artist LIMIT 5
), months AS (
    SELECT to_char(day, 'YYYY-MM') AS month, count(DISTINCT day) AS days, count(DISTINCT track_id) AS tracks
    FROM entries WHERE $5::text = 'year'
    GROUP BY 1
), years AS (
    SELECT DISTINCT extract(year FROM day)::int AS year FROM history
)
SELECT json_build_object(
    'period', $5::text, 'year', $6::int,
    'days', count(DISTINCT day),
    'tracks', count(DISTINCT track_id),
    'artists', count(DISTINCT nullif(lower(artist), '')),
    'top_tracks', COALESCE((
        SELECT json_agg(json_build_object('id', t.id, 'title', t.title, 'artist', t.artist, 'days', r.days)
                        ORDER BY r.days DESC, t.id)
        FROM top_tracks r JOIN tracks t ON t.id = r.track_id
    ), '[]'::json),
    'top_artists', COALESCE((SELECT json_agg(a ORDER BY a.days DESC, a.artist) FROM top_artists a), '[]'::json),
    'months', COALESCE((SELECT json_agg(m ORDER BY m.month) FROM months m), '[]'::json),
    'years', COALESCE((SELECT json_agg(year ORDER BY year DESC) FROM years), '[]'::json)
) FROM entries`, userID, today, start, end, period, year).Scan(&out)
	return out, err
}
