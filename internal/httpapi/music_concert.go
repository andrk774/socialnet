package httpapi

import (
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type trackConcert struct {
	Date      string  `json:"date"`
	Place     string  `json:"place"`
	Venue     string  `json:"venue"`
	TicketURL *string `json:"ticket_url,omitempty"`
}

// Links come from the uploader. Only permit unambiguous HTTPS URLs with a
// DNS host, no credentials and the default port. Never fetch these from the API.
var ticketHost = regexp.MustCompile(`(?i)^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$`)

func validTicketURL(raw string) bool {
	if raw == "" {
		return true
	}
	if len(raw) > 2048 || strings.ContainsAny(raw, "\\<>\"{}|^\x60") || strings.IndexFunc(raw, func(r rune) bool {
		return unicode.IsControl(r) || unicode.IsSpace(r) || unicode.Is(unicode.Cf, r)
	}) >= 0 {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Opaque != "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	if len(host) > 253 || !ticketHost.MatchString(host) || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return false
	}
	return u.Host == u.Hostname() || u.Host == u.Hostname()+":443"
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
	return single(c.Place, 80) && single(c.Venue, 160) && (c.TicketURL == nil || validTicketURL(*c.TicketURL))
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
		err = pool.QueryRow(ctx, `SELECT to_char(concert_date,'YYYY-MM-DD'),place,venue,ticket_url FROM track_concerts
    WHERE track_id=$1 AND concert_date >= $2::date`, t.ID, earliest).Scan(&c.Date, &c.Place, &c.Venue, &c.TicketURL)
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
		// Older clients do not send ticket_url. An explicit empty string clears the link.
		err = pool.QueryRow(ctx, `INSERT INTO track_concerts(track_id,concert_date,place,venue,ticket_url)
    SELECT id,$2::date,$3,$4,coalesce($6::text,'') FROM tracks WHERE id=$1 AND uploader_id=$5 AND removed_at IS NULL
    ON CONFLICT(track_id) DO UPDATE SET concert_date=excluded.concert_date,place=excluded.place,venue=excluded.venue,
    ticket_url=coalesce($6::text,track_concerts.ticket_url) RETURNING ticket_url`,
			t.ID, c.Date, c.Place, c.Venue, me, c.TicketURL).Scan(&c.TicketURL)
		if errors.Is(err, pgx.ErrNoRows) {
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

// Show concerts for artists in subscriptions or saved music. Only return
// upcoming listings tied to available tracks. No location data is needed.
func (s *Server) handleMusicConcerts(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	rows, err := s.store.Pool().Query(ctx, `
        WITH artists AS (
          SELECT artist FROM music_artist_subscriptions WHERE user_id=$1
          UNION
          SELECT lower(btrim(t.artist)) FROM user_tracks m
          JOIN tracks t ON t.id=m.track_id AND t.removed_at IS NULL
          WHERE m.user_id=$1 AND btrim(t.artist)<>''
            AND NOT EXISTS(SELECT 1 FROM music_track_preferences p WHERE p.user_id=$1 AND p.track_id=t.id AND p.hidden)
        )
        SELECT min(btrim(t.artist)),to_char(c.concert_date,'YYYY-MM-DD'),c.place,c.venue,max(c.ticket_url)
        FROM track_concerts c JOIN tracks t ON t.id=c.track_id AND t.removed_at IS NULL
        JOIN artists a ON a.artist=lower(btrim(t.artist))
        WHERE c.concert_date >= $2::date
         AND NOT EXISTS(SELECT 1 FROM music_track_preferences p WHERE p.user_id=$1 AND p.track_id=t.id AND p.hidden)
        GROUP BY c.concert_date,a.artist,c.place,c.venue
        ORDER BY c.concert_date,a.artist,c.place,c.venue LIMIT 100`,
		userIDFrom(ctx), time.Now().UTC().Add(-12*time.Hour).Format(time.DateOnly))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	type listing struct {
		Artist string `json:"artist"`
		trackConcert
	}
	concerts := []listing{}
	for rows.Next() {
		var c listing
		var ticket string
		if err := rows.Scan(&c.Artist, &c.Date, &c.Place, &c.Venue, &ticket); err != nil {
			s.internalError(w, r, err)
			return
		}
		if ticket != "" && validTicketURL(ticket) {
			c.TicketURL = &ticket
		}
		concerts = append(concerts, c)
	}
	if err := rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": concerts})
}
