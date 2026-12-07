package httpapi

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"socialnet/internal/store"
)

func (s *Server) handleContentLocation(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Location *struct {
			Lat  *float64 `json:"lat"`
			Lon  *float64 `json:"lon"`
			Name string   `json:"name"`
		} `json:"location"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	var loc *store.ContentLocation
	if req.Location != nil {
		if req.Location.Lat == nil || req.Location.Lon == nil {
			writeError(w, 422, "invalid_location", "Укажите широту и долготу")
			return
		}
		loc = &store.ContentLocation{Lat: *req.Location.Lat, Lon: *req.Location.Lon, Name: req.Location.Name}
		if !loc.Valid() {
			writeError(w, 422, "invalid_location", "Проверьте координаты и название места")
			return
		}
	}
	id := chi.URLParam(r, "id")
	var err error
	if strings.Contains(r.URL.Path, "/photos/") {
		if !validUUID(id) {
			writeError(w, 404, "not_found", "Фотография не найдена")
			return
		}
		err = s.store.SetPhotoLocation(r.Context(), userIDFrom(r.Context()), id, loc)
	} else {
		n, e := strconv.ParseInt(id, 10, 64)
		if e != nil || n < 1 {
			writeError(w, 404, "not_found", "Запись не найдена")
			return
		}
		if _, err = s.store.PostForViewer(r.Context(), userIDFrom(r.Context()), n); err == nil {
			err = s.store.SetPostLocation(r.Context(), userIDFrom(r.Context()), n, loc)
		}
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "Материал недоступен")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handleGeoSearch(w http.ResponseWriter, r *http.Request) {
	v := r.URL.Query()
	bad := func() {
		writeError(w, 400, "invalid_geo_query", "Проверьте координаты, радиус (100 м–100 км) и диапазон дат")
	}
	number := func(key string) (float64, bool) {
		n, e := strconv.ParseFloat(v.Get(key), 64)
		return n, e == nil && !math.IsNaN(n) && !math.IsInf(n, 0)
	}
	lat, ok := number("lat")
	if !ok || lat < -90 || lat > 90 {
		bad()
		return
	}
	lon, ok := number("lon")
	if !ok || lon < -180 || lon > 180 {
		bad()
		return
	}
	radius, ok := number("radius")
	if !ok || radius < 100 || radius > 100000 {
		bad()
		return
	}
	q := store.GeoQuery{Lat: lat, Lon: lon, Radius: radius, Kind: v.Get("kind"), Sort: v.Get("sort"), Text: strings.TrimSpace(v.Get("q"))}
	if q.Kind == "" {
		q.Kind = "all"
	}
	if q.Sort == "" {
		q.Sort = "newest"
	}
	if (q.Kind != "all" && q.Kind != "photos" && q.Kind != "posts") || (q.Sort != "newest" && q.Sort != "distance") || utf8.RuneCountInString(q.Text) > 100 {
		bad()
		return
	}
	if raw := v.Get("offset"); raw != "" {
		n, e := strconv.Atoi(raw)
		if e != nil || n < 0 || n > 9990 {
			bad()
			return
		}
		q.Offset = n
	}
	for key, dest := range map[string]**time.Time{"from": &q.From, "until": &q.Until} {
		if raw := v.Get(key); raw != "" {
			t, e := time.Parse(time.RFC3339, raw)
			if e != nil {
				bad()
				return
			}
			*dest = &t
		}
	}
	if q.From != nil && q.Until != nil && !q.From.Before(*q.Until) {
		bad()
		return
	}
	items, err := s.store.SearchGeo(r.Context(), userIDFrom(r.Context()), q)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var next *int
	if len(items) > 30 {
		items = items[:30]
		if q.Offset < 9990 {
			n := q.Offset + 30
			next = &n
		}
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, 200, map[string]any{"items": items, "next_offset": next})
}
