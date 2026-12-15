package httpapi

import (
	"errors"
	"github.com/jackc/pgx/v5"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"
)

func (s *Server) audience(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	days := 30
	if val := r.URL.Query().Get("days"); val != "" {
		days, _ = strconv.Atoi(val)
	}
	if days != 7 && days != 30 && days != 90 {
		writeError(w, 422, "invalid_days", "Выберите 7, 30 или 90 дней")
		return
	}
	data, err := s.store.Audience(r.Context(), days)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, data)
}
func (s *Server) audienceCard(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	v := viewerFrom(r.Context())
	data, err := s.store.AudienceCard(r.Context(), id, v.ID, v.Can("audit.read"))
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, 200, nil)
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, data)
}
func (s *Server) screenMinute(w http.ResponseWriter, r *http.Request) {
	var m struct {
		Section  string `json:"section"`
		Platform string `json:"platform"`
		Model    string `json:"model"`
		OS       string `json:"os"`
		Version  string `json:"version"`
	}
	if !decodeJSON(w, r, &m) {
		return
	}
	errs := map[string]string{}
	oneOf(errs, "section", &m.Section, "feed", "music", "clips", "messages", "video", "search", "profile", "groups", "other")
	oneOf(errs, "platform", &m.Platform, "Android", "Web", "iOS")
	for _, v := range []string{m.Model, m.OS, m.Version} {
		if len(v) > 64 || strings.IndexFunc(v, unicode.IsControl) >= 0 {
			errs["device"] = "invalid"
		}
	}
	if len(errs) > 0 || m.Section == "" || m.Platform == "" {
		writeError(w, 422, "invalid_sample", "Некорректные данные")
		return
	}
	_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO audience_minutes(user_id,section,platform,model,os,version)
 VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, userIDFrom(r.Context()), m.Section, m.Platform, strings.TrimSpace(m.Model), strings.TrimSpace(m.OS), strings.TrimSpace(m.Version))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) creatorAudience(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	q := r.URL.Query()
	a, e1 := time.Parse("2006-01-02", q.Get("start"))
	b, e2 := time.Parse("2006-01-02", q.Get("end"))
	kind := q.Get("kind")
	if e1 != nil || e2 != nil || b.Before(a) || b.Sub(a) > 366*24*time.Hour || (kind != "post" && kind != "story") {
		writeError(w, 422, "invalid_range", "Проверьте тип публикации и даты")
		return
	}
	data, err := s.store.CreatorAudience(r.Context(), userIDFrom(r.Context()), kind, a, b.AddDate(0, 0, 1))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, data)
}
