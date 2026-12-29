package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"socialnet/internal/store"
)

func (s *Server) discoveryRoutes(r chi.Router) {
	dating := r.With(s.requireDatingAge)
	dating.Get("/dating", s.datingList)
	dating.Get("/dating/me", s.datingMe)
	dating.Put("/dating/me", s.datingSave)
	dating.Post("/dating/{id}/like", s.datingLike)
	dating.Post("/dating/boost", s.datingBoost)
	r.Get("/market", s.marketList)
	r.Get("/market/products/{id}/feedback", s.marketFeedback)
	r.Put("/market/products/{id}/feedback", s.marketFeedback)
	r.Delete("/market/products/{id}/feedback", s.marketFeedback)
	r.Post("/market/products", s.marketSave)
	r.Put("/market/products/{id}", s.marketSave)
	r.Get("/market/cart", s.marketCart)
	r.Put("/market/cart", s.marketCart)
	r.Get("/market/orders", s.marketOrders)
	r.Post("/market/orders", s.marketCheckout)
	r.Post("/market/orders/{id}/status", s.marketStatus)
	r.Get("/loyalty", s.loyalty)
	r.Post("/loyalty/redeem", s.loyaltyRedeem)
	r.Get("/spoken", s.spokenList)
	r.Get("/spoken/uploads", s.spokenUploads)
	r.Post("/spoken", s.spokenSave)
	r.Put("/spoken/{id}", s.spokenSave)
	r.Get("/spoken/{id}", s.spokenDetail)
	r.Post("/spoken/{id}/episodes", s.spokenEpisode)
	r.Post("/spoken/{id}/subscribe", s.spokenSubscribe)
	r.Put("/spoken/episodes/{id}/progress", s.spokenProgress)
	r.Get("/games/rankings", s.gameList)
	r.Get("/games/{id}/ranking", s.gameRanking)
	r.Post("/games/{id}/achievements", s.gameAchievement)
	r.Post("/games/{id}/scores", s.gameScore)
}

// Only fixed SQL supplied by handlers reaches this helper; values remain parameters.
func (s *Server) discoveryJSON(w http.ResponseWriter, r *http.Request, sql string, args ...any) {
	var raw []byte
	if err := s.store.Pool().QueryRow(r.Context(), sql, args...).Scan(&raw); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "Не найдено")
			return
		}
		s.internalError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, json.RawMessage(raw))
}
func validText(v string, min, max int) bool {
	n := utf8.RuneCountInString(strings.TrimSpace(v))
	return n >= min && n <= max
}

func (s *Server) requireDatingAge(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		restricted, err := s.store.KnownMinor(r.Context(), userIDFrom(r.Context()))
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if restricted {
			writeError(w, 403, "age_restricted", "Знакомства доступны с 18 лет.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

const datingEligible = `NOT ` + store.KnownMinorSQL + ` AND p.visible AND u.banned_at IS NULL AND u.deleted_at IS NULL
 AND p.birth_date<=CURRENT_DATE-interval '18 years'
 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=u.id) OR (blocked_id=$1 AND blocker_id=u.id))`

func (s *Server) datingMe(w http.ResponseWriter, r *http.Request) {
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('profile',(SELECT to_jsonb(p) FROM dating_profiles p WHERE user_id=$1))`, userIDFrom(r.Context()))
}
func (s *Server) datingSave(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Birth     string `json:"birth_date"`
		City      string `json:"city"`
		Bio       string `json:"bio"`
		Interests string `json:"interests"`
		Visible   bool   `json:"visible"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	b, err := time.Parse("2006-01-02", v.Birth)
	now := time.Now().UTC()
	if err != nil || b.After(now.AddDate(-18, 0, 0)) || b.Before(now.AddDate(-100, 0, 0)) || !validText(v.Bio, 1, 1000) || !validText(v.City, 1, 100) || !validText(v.Interests, 0, 300) {
		writeError(w, 422, "validation", "Знакомства доступны с 18 лет. Проверьте дату рождения, город и описание.")
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO dating_profiles(user_id,birth_date,city,bio,interests,visible) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(user_id) DO UPDATE SET city=EXCLUDED.city,bio=EXCLUDED.bio,interests=EXCLUDED.interests,visible=EXCLUDED.visible,updated_at=now()
 WHERE dating_profiles.birth_date=EXCLUDED.birth_date`, userIDFrom(r.Context()), b, strings.TrimSpace(v.City), strings.TrimSpace(v.Bio), strings.TrimSpace(v.Interests), v.Visible)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "birth_date", "Дата рождения сохранена и не меняется из анкеты")
		return
	}
	w.WriteHeader(204)
}
func (s *Server) datingList(w http.ResponseWriter, r *http.Request) {
	mode := r.URL.Query().Get("mode")
	if mode != "" && mode != "likes" && mode != "incoming" && mode != "matches" {
		writeError(w, 422, "mode", "Неизвестный список")
		return
	}
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('items',COALESCE(jsonb_agg(x),'[]')) FROM (
 SELECT u.id,u.username,u.first_name,u.last_name,p.city,p.bio,p.interests,date_part('year',age(p.birth_date))::int AS age,
 EXISTS(SELECT 1 FROM dating_likes a JOIN dating_likes b ON a.sender_id=b.target_id AND a.target_id=b.sender_id WHERE a.sender_id=$1 AND a.target_id=u.id AND a.kind<>'pass' AND b.kind<>'pass') AS matched,
 COALESCE((SELECT kind FROM dating_likes WHERE sender_id=u.id AND target_id=$1),'') AS incoming
 FROM dating_profiles p JOIN users u ON u.id=p.user_id WHERE u.id<>$1 AND `+datingEligible+`
 AND EXISTS(SELECT 1 FROM dating_profiles me WHERE me.user_id=$1 AND me.visible AND me.birth_date<=CURRENT_DATE-interval '18 years')
 AND ($2='' OR lower(p.city)=lower($2)) AND ($3='' OR strpos(lower(p.interests),lower($3))>0)
 AND (($4='' AND NOT EXISTS(SELECT 1 FROM dating_likes WHERE sender_id=$1 AND target_id=u.id))
 OR ($4='likes' AND EXISTS(SELECT 1 FROM dating_likes WHERE sender_id=$1 AND target_id=u.id AND kind<>'pass'))
 OR ($4='incoming' AND EXISTS(SELECT 1 FROM dating_likes WHERE sender_id=u.id AND target_id=$1 AND kind<>'pass'))
 OR ($4='matches' AND EXISTS(SELECT 1 FROM dating_likes a JOIN dating_likes b ON a.sender_id=b.target_id AND a.target_id=b.sender_id WHERE a.sender_id=$1 AND a.target_id=u.id AND a.kind<>'pass' AND b.kind<>'pass')))
 ORDER BY COALESCE(p.boosted_until>now(),false) DESC,p.updated_at DESC,u.id LIMIT 60) x`, userIDFrom(r.Context()), strings.TrimSpace(r.URL.Query().Get("city")), strings.TrimSpace(r.URL.Query().Get("interest")), mode)
}
func (s *Server) datingLike(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		Kind string `json:"kind"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if v.Kind != "like" && v.Kind != "super" && v.Kind != "pass" {
		writeError(w, 422, "kind", "Выберите действие")
		return
	}
	ctx := r.Context()
	uid := userIDFrom(ctx)
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var visible bool
	err = tx.QueryRow(ctx, `SELECT visible FROM dating_profiles WHERE user_id=$1 FOR UPDATE`, uid).Scan(&visible)
	if err != nil || !visible {
		writeError(w, 409, "profile", "Сначала опубликуйте свою анкету")
		return
	}
	if v.Kind == "super" {
		var n int
		err = tx.QueryRow(ctx, `SELECT count(*) FROM dating_superlike_events WHERE user_id=$1 AND created_at>now()-interval '24 hours'`, uid).Scan(&n)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if n >= 5 {
			writeError(w, 429, "limit", "Доступно 5 суперлайков за 24 часа")
			return
		}
	}
	tag, err := tx.Exec(ctx, `INSERT INTO dating_likes(sender_id,target_id,kind) SELECT $1,$2,$3 FROM dating_profiles p JOIN users u ON u.id=p.user_id WHERE u.id=$2 AND u.id<>$1 AND `+datingEligible+`
 ON CONFLICT(sender_id,target_id) DO UPDATE SET kind=EXCLUDED.kind,created_at=now()`, uid, id, v.Kind)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "profile", "Анкета недоступна")
		return
	}
	if v.Kind == "super" {
		if _, err = tx.Exec(ctx, `INSERT INTO dating_superlike_events(user_id) VALUES($1)`, uid); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}
func (s *Server) datingBoost(w http.ResponseWriter, r *http.Request) {
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE dating_profiles SET boosted_until=now()+interval '30 minutes',last_boost=now() WHERE user_id=$1 AND visible AND (last_boost IS NULL OR last_boost<now()-interval '24 hours')`, userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "boost", "Продвижение доступно раз в 24 часа для опубликованной анкеты")
		return
	}
	w.WriteHeader(204)
}
