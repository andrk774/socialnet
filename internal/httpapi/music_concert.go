package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type trackConcert struct {
	Date  string `json:"date"`
	Place string `json:"place"`
	Venue string `json:"venue"`
}

func (c *trackConcert) valid(today string) bool {
	c.Place = strings.TrimSpace(c.Place)
	c.Venue = strings.TrimSpace(c.Venue)
	day, err := time.Parse(time.DateOnly, c.Date)
	if err != nil || day.Format(time.DateOnly) != c.Date || c.Date < today {
		return false
	}
	single := func(s string, max int) bool {
		return s != "" && utf8.RuneCountInString(s) <= max && strings.IndexFunc(s, unicode.IsControl) < 0 && !strings.ContainsAny(s, "\u2028\u2029")
	}
	return single(c.Place, 80) && single(c.Venue, 160)
}

func (s *Server) handleTrackConcert(w http.ResponseWriter, r *http.Request) {
	t, ok := s.trackParam(w, r)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	me := userIDFrom(r.Context())
	if r.Method != http.MethodGet && t.UploaderID != me {
		writeError(w, 403, "forbidden", "only the uploader may edit the concert")
		return
	}
	ctx, pool := r.Context(), s.store.Pool()
	var c trackConcert
	var err error
	// Calendar dates are local to the venue. Keep a listing through the last
	// possible midnight; clients also check their own calendar day.
	earliest := time.Now().UTC().Add(-12 * time.Hour).Format(time.DateOnly)
	switch r.Method {
	case http.MethodGet:
		err = pool.QueryRow(ctx, `SELECT to_char(concert_date,'YYYY-MM-DD'),place,venue FROM track_concerts
    WHERE track_id=$1 AND concert_date >= $2::date`, t.ID, earliest).Scan(&c.Date, &c.Place, &c.Venue)
		if errors.Is(err, pgx.ErrNoRows) {
			err = nil
		}
	case http.MethodPut:
		if !decodeJSON(w, r, &c) {
			return
		}
		if !c.valid(earliest) {
			writeError(w, 422, "validation_failed", "invalid concert details")
			return
		}
		cmd, e := pool.Exec(ctx, `INSERT INTO track_concerts(track_id,concert_date,place,venue)
    SELECT id,$2::date,$3,$4 FROM tracks WHERE id=$1 AND uploader_id=$5 AND removed_at IS NULL
    ON CONFLICT(track_id) DO UPDATE SET concert_date=excluded.concert_date,place=excluded.place,venue=excluded.venue`,
			t.ID, c.Date, c.Place, c.Venue, me)
		err = e
		if err == nil && cmd.RowsAffected() == 0 {
			writeError(w, 404, "not_found", "track not found")
			return
		}
	case http.MethodDelete:
		_, err = pool.Exec(ctx, `DELETE FROM track_concerts WHERE track_id=$1`, t.ID)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var concert *trackConcert
	if c.Date != "" {
		concert = &c
	}
	writeJSON(w, 200, map[string]any{"concert": concert})
}
