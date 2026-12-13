package httpapi

import (
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"strings"
	"time"
	_ "time/tzdata" // Minimal production images may lack IANA time zone data.
)

func (s *Server) bookingRoutes(r chi.Router) {
	r.Get("/booking", s.bookingList)
	r.Post("/booking/slots", s.bookingCreateSlot)
	r.Post("/booking/slots/{id}/reserve", s.bookingReserve)
	r.Post("/booking/slots/{id}/close", s.bookingClose)
	r.Post("/booking/{id}/cancel", s.bookingCancel)
}
func (s *Server) bookingList(w http.ResponseWriter, r *http.Request) {
	var raw []byte
	e := s.store.Pool().QueryRow(r.Context(), `SELECT jsonb_build_object(
 'slots',COALESCE((SELECT jsonb_agg(x ORDER BY starts_at) FROM (
 SELECT b.id,b.owner_id,u.username,b.title,b.starts_at,b.ends_at FROM booking_slots b JOIN users u ON u.id=b.owner_id
 WHERE NOT closed AND starts_at>now() AND u.deleted_at IS NULL AND u.banned_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM bookings a WHERE a.slot_id=b.id AND a.status='booked')
 AND NOT EXISTS(SELECT 1 FROM blocks z WHERE (z.blocker_id=$1 AND z.blocked_id=u.id) OR (z.blocker_id=u.id AND z.blocked_id=$1))
 ORDER BY starts_at LIMIT 200) x),'[]'),
 'schedule',COALESCE((SELECT jsonb_agg(x ORDER BY starts_at) FROM (SELECT b.id,b.title,b.starts_at,b.ends_at,b.closed,
 (SELECT a.id FROM bookings a WHERE a.slot_id=b.id AND a.status='booked') booking_id FROM booking_slots b WHERE b.owner_id=$1 AND b.ends_at>now()-interval '30 days' ORDER BY starts_at LIMIT 300) x),'[]'),
 'bookings',COALESCE((SELECT jsonb_agg(x ORDER BY starts_at DESC) FROM (
 SELECT a.id,a.slot_id,a.guest_id,a.note,a.status,b.owner_id,b.title,b.starts_at,b.ends_at,u.username guest_name,o.username owner_name
 FROM bookings a JOIN booking_slots b ON b.id=a.slot_id JOIN users u ON u.id=a.guest_id JOIN users o ON o.id=b.owner_id
 WHERE a.guest_id=$1 OR b.owner_id=$1 ORDER BY b.starts_at DESC LIMIT 200) x),'[]'))`, userIDFrom(r.Context())).Scan(&raw)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, json.RawMessage(raw))
}

type bookingRecurrence struct {
	Frequency string `json:"frequency"`
	Count     int    `json:"count"`
	Zone      string `json:"time_zone"`
}

// Each occurrence starts at the same local clock time and keeps the initial
// duration. Reject missing local times rather than silently shifting the slot.
func bookingStarts(first, limit time.Time, rule *bookingRecurrence) ([]time.Time, bool) {
	if rule == nil {
		return []time.Time{first}, true
	}
	if rule.Count < 2 || rule.Count > 26 || rule.Zone == "" || rule.Zone == "Local" || len(rule.Zone) > 64 {
		return nil, false
	}
	days := 1
	switch rule.Frequency {
	case "daily":
	case "weekly":
		days = 7
	default:
		return nil, false
	}
	zone, err := time.LoadLocation(rule.Zone)
	if err != nil {
		return nil, false
	}
	local := first.In(zone)
	starts := []time.Time{first}
	for i := 1; i < rule.Count; i++ {
		next := local.AddDate(0, 0, i*days)
		if next.After(limit) || next.Hour() != local.Hour() || next.Minute() != local.Minute() || next.Sub(starts[i-1]) < 8*time.Hour {
			return nil, false
		}
		starts = append(starts, next)
	}
	return starts, true
}

func (s *Server) bookingCreateSlot(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Title      string             `json:"title"`
		Start      time.Time          `json:"starts_at"`
		End        time.Time          `json:"ends_at"`
		Recurrence *bookingRecurrence `json:"recurrence"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	v.Title = strings.TrimSpace(v.Title)
	now := time.Now()
	limit := now.AddDate(0, 6, 0)
	if !validFormText(v.Title, 1, 160) || !v.Start.After(now) || v.Start.After(limit) || v.End.Sub(v.Start) < 15*time.Minute || v.End.Sub(v.Start) > 8*time.Hour {
		writeError(w, 422, "validation", "Укажите название и будущий интервал от 15 минут до 8 часов, не дальше полугода")
		return
	}
	starts, ok := bookingStarts(v.Start, limit, v.Recurrence)
	if !ok {
		writeError(w, 422, "validation", "Укажите от 2 до 26 дат в пределах полугода и проверьте время в выбранном часовом поясе")
		return
	}
	ends := make([]time.Time, len(starts))
	for i, start := range starts {
		ends[i] = start.Add(v.End.Sub(v.Start))
	}
	tx, e := s.store.Pool().Begin(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	uid := userIDFrom(r.Context())
	if _, e = tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(714031113,$1::integer)`, uid); e != nil {
		s.internalError(w, r, e)
		return
	}
	var conflict bool
	e = tx.QueryRow(r.Context(), `SELECT EXISTS(
 SELECT 1 FROM booking_slots b JOIN unnest($2::timestamptz[], $3::timestamptz[]) AS slot(start_at,end_at)
 ON b.starts_at<slot.end_at AND b.ends_at>slot.start_at WHERE b.owner_id=$1 AND NOT b.closed)
 OR (SELECT count(*) FROM booking_slots WHERE owner_id=$1 AND NOT closed AND ends_at>now()) + cardinality($2::timestamptz[]) > 300`, uid, starts, ends).Scan(&conflict)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if conflict {
		writeError(w, 409, "conflict", "Интервал пересекается с расписанием или достигнут лимит 300 интервалов")
		return
	}
	ids := make([]int64, len(starts))
	for i, start := range starts {
		e = tx.QueryRow(r.Context(), `INSERT INTO booking_slots(owner_id,title,starts_at,ends_at) VALUES($1,$2,$3,$4) RETURNING id`, uid, v.Title, start, ends[i]).Scan(&ids[i])
		if e != nil {
			s.internalError(w, r, e)
			return
		}
	}
	if e = tx.Commit(r.Context()); e != nil {
		s.internalError(w, r, e)
		return
	}
	response := map[string]any{"id": ids[0]}
	if v.Recurrence != nil {
		response["ids"] = ids
	}
	writeJSON(w, 201, response)
}
func (s *Server) bookingReserve(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		Note string `json:"note"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !validFormText(v.Note, 0, 1000) {
		writeError(w, 422, "validation", "Комментарий не длиннее 1000 символов")
		return
	}
	uid := userIDFrom(r.Context())
	tx, e := s.store.Pool().Begin(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	// Serialize the guest's requests as well as reservations for the same slot.
	if _, e = tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(714031114,$1::integer)`, uid); e != nil {
		s.internalError(w, r, e)
		return
	}
	var owner int64
	var start time.Time
	var closed bool
	e = tx.QueryRow(r.Context(), `SELECT b.owner_id,b.starts_at,b.closed FROM booking_slots b JOIN users u ON u.id=b.owner_id WHERE b.id=$1 AND u.banned_at IS NULL AND u.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM blocks z WHERE (z.blocker_id=$2 AND z.blocked_id=u.id) OR (z.blocker_id=u.id AND z.blocked_id=$2)) FOR UPDATE OF b`, id, uid).Scan(&owner, &start, &closed)
	if errors.Is(e, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Интервал недоступен")
		return
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if owner == uid || closed || !start.After(time.Now()) {
		writeError(w, 409, "unavailable", "Интервал недоступен для записи")
		return
	}
	var existing, guest int64
	e = tx.QueryRow(r.Context(), `SELECT id,guest_id FROM bookings WHERE slot_id=$1 AND status='booked'`, id).Scan(&existing, &guest)
	if e == nil {
		if guest == uid {
			writeJSON(w, 200, map[string]any{"id": existing})
			return
		}
		writeError(w, 409, "occupied", "Это время уже занято")
		return
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		s.internalError(w, r, e)
		return
	}
	var count int
	e = tx.QueryRow(r.Context(), `SELECT count(*) FROM bookings a JOIN booking_slots b ON b.id=a.slot_id WHERE guest_id=$1 AND status='booked' AND ends_at>now()`, uid).Scan(&count)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if count >= 50 {
		writeError(w, 409, "limit", "Лимит активных записей — 50")
		return
	}
	e = tx.QueryRow(r.Context(), `INSERT INTO bookings(slot_id,guest_id,note) VALUES($1,$2,$3) RETURNING id`, id, uid, strings.TrimSpace(v.Note)).Scan(&existing)
	if e == nil {
		e = tx.Commit(r.Context())
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	writeJSON(w, 201, map[string]any{"id": existing})
}
func (s *Server) bookingCancel(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	tag, e := s.store.Pool().Exec(r.Context(), `UPDATE bookings a SET status='cancelled',cancelled_at=COALESCE(cancelled_at,now()) FROM booking_slots b WHERE a.id=$1 AND b.id=a.slot_id AND (a.guest_id=$2 OR b.owner_id=$2)`, id, userIDFrom(r.Context()))
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Запись не найдена")
		return
	}
	w.WriteHeader(204)
}
func (s *Server) bookingClose(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	tx, e := s.store.Pool().Begin(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	tag, e := tx.Exec(r.Context(), `UPDATE booking_slots SET closed=true WHERE id=$1 AND owner_id=$2`, id, userIDFrom(r.Context()))
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Интервал не найден")
		return
	}
	_, e = tx.Exec(r.Context(), `UPDATE bookings SET status='cancelled',cancelled_at=now() WHERE slot_id=$1 AND status='booked'`, id)
	if e == nil {
		e = tx.Commit(r.Context())
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	w.WriteHeader(204)
}
