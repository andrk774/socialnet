package httpapi

import (
	"net/http"
	"net/url"
	"strconv"
	"time"
)

type musicStatsWindow struct {
	period            string
	year              int
	start, end, today time.Time
}

func musicStatsPeriod(q url.Values, now time.Time) (musicStatsWindow, bool) {
	today := now.UTC().Truncate(24 * time.Hour)
	window := musicStatsWindow{period: q.Get("period"), year: today.Year(), end: today, today: today}
	if len(q["period"]) > 1 || len(q["year"]) > 1 || (q.Has("year") && window.period != "year") {
		return window, false
	}
	if !q.Has("period") {
		window.period = "30"
	}
	switch window.period {
	case "30", "90":
		days, _ := strconv.Atoi(window.period)
		window.start = today.AddDate(0, 0, 1-days)
	case "all":
		window.start = time.Date(2000, 1, 1, 0, 0, 0, 0, time.UTC)
	case "year":
		if q.Has("year") {
			year, err := strconv.Atoi(q.Get("year"))
			if err != nil || year < 2000 || year > today.Year() {
				return window, false
			}
			window.year = year
		}
		window.start = time.Date(window.year, 1, 1, 0, 0, 0, 0, time.UTC)
		if window.year < today.Year() {
			window.end = window.start.AddDate(1, 0, -1)
		}
	default:
		return window, false
	}
	return window, true
}

func (s *Server) musicStats(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	window, ok := musicStatsPeriod(r.URL.Query(), time.Now())
	if !ok {
		writeError(w, http.StatusUnprocessableEntity, "validation", "Некорректный период прослушивания.")
		return
	}
	ctx := r.Context()
	result, err := s.store.MusicStats(ctx, userIDFrom(ctx), window.period, window.year, window.start, window.end, window.today)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
