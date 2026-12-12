package httpapi

import "net/http"

func (s *Server) eventReminder(w http.ResponseWriter, r *http.Request) {
	e, ok := s.eventParam(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	pool := s.store.Pool()
	uid := userIDFrom(ctx)
	var minutes int
	var err error
	if r.Method == http.MethodGet {
		err = pool.QueryRow(ctx, `SELECT coalesce((SELECT minutes FROM event_reminders WHERE user_id=$1 AND event_id=$2),0)`, uid, e.ID).Scan(&minutes)
	} else {
		var in struct {
			Minutes *int `json:"minutes"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		if in.Minutes == nil || *in.Minutes < 0 || *in.Minutes > 10080 {
			writeError(w, 422, "validation_failed", "expected 0..10080 minutes")
			return
		}
		minutes = *in.Minutes
		if minutes == 0 {
			_, err = pool.Exec(ctx, `DELETE FROM event_reminders WHERE user_id=$1 AND event_id=$2`, uid, e.ID)
		} else {
			_, err = pool.Exec(ctx, `INSERT INTO event_reminders(user_id,event_id,minutes) VALUES($1,$2,$3)
 ON CONFLICT(user_id,event_id) DO UPDATE SET minutes=excluded.minutes`, uid, e.ID, minutes)
		}
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]int{"minutes": minutes})
}

func (s *Server) dueEvents(w http.ResponseWriter, r *http.Request) {
	events, err := s.store.DueEvents(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": events})
}
