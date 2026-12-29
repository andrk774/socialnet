package httpapi

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"socialnet/internal/arcade"
	"socialnet/internal/store"
	"time"
)

func (s *Server) arcadeRoutes(r chi.Router) {
	r.Get("/arcade/saves/{game}", s.arcadeSave)
	r.With(limitBody(1<<20)).Put("/arcade/saves/{game}", s.arcadeSave)
	r.With(limitMiddleware(s.limiter("arcade-runs", .1, 4))).Post("/arcade/runs", s.arcadeRun)
	r.With(limitBody(1<<20), limitMiddleware(s.limiter("arcade-finish", .2, 4))).Post("/arcade/runs/{id}", s.arcadeFinish)
	r.Get("/arcade/ranking", s.arcadeRanking)
}
func arcadeGame(id string) bool {
	switch id {
	case "tetris", "snake", "merge", "mines", "sudoku":
		return true
	}
	return false
}
func (s *Server) arcadeSave(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	id := chi.URLParam(r, "game")
	if !arcadeGame(id) {
		writeError(w, 404, "game", "Игра не найдена")
		return
	}
	uid := userIDFrom(r.Context())
	if r.Method == "GET" {
		var rev int64
		var raw []byte
		err := s.store.Pool().QueryRow(r.Context(), `SELECT revision,data FROM arcade_saves WHERE user_id=$1 AND game=$2`, uid, id).Scan(&rev, &raw)
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, 200, map[string]any{"revision": 0, "data": nil})
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"revision": rev, "data": json.RawMessage(raw)})
		return
	}
	var v struct {
		Revision int64           `json:"revision"`
		Data     json.RawMessage `json:"data"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	var shape struct {
		V        int            `json:"v"`
		Stats    map[string]any `json:"stats"`
		Settings map[string]any `json:"settings"`
	}
	if v.Revision < 0 || len(v.Data) > 950000 || json.Unmarshal(v.Data, &shape) != nil || shape.V != 1 || shape.Stats == nil || shape.Settings == nil {
		writeError(w, 422, "save", "Некорректное сохранение")
		return
	}
	var rev int64
	var err error
	if v.Revision == 0 {
		err = s.store.Pool().QueryRow(r.Context(), `INSERT INTO arcade_saves(user_id,game,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING revision`, uid, id, v.Data).Scan(&rev)
	} else {
		err = s.store.Pool().QueryRow(r.Context(), `UPDATE arcade_saves SET data=$4,revision=revision+1,updated_at=now() WHERE user_id=$1 AND game=$2 AND revision=$3 RETURNING revision`, uid, id, v.Revision, v.Data).Scan(&rev)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "conflict", "Сохранение изменилось на другом устройстве")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"revision": rev})
}
func (s *Server) arcadeRun(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Mode string `json:"mode"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if v.Mode != "classic" && v.Mode != "sprint" {
		writeError(w, 422, "mode", "Выберите классический режим или 40 линий")
		return
	}
	var random [20]byte
	if _, err := rand.Read(random[:]); err != nil {
		s.internalError(w, r, err)
		return
	}
	seed := binary.LittleEndian.Uint32(random[16:])
	if seed == 0 {
		seed = 1
	}
	id := fmt.Sprintf("%x-%x-%x-%x-%x", random[:4], random[4:6], random[6:8], random[8:10], random[10:16])
	uid := userIDFrom(r.Context())
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }() //nolint:errcheck
	if _, err = tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock($1)`, uid+8120000000); err != nil {
		s.internalError(w, r, err)
		return
	}
	var n int
	if err = tx.QueryRow(r.Context(), `SELECT count(*) FROM arcade_runs WHERE user_id=$1 AND created_at>now()-interval '1 day'`, uid).Scan(&n); err != nil {
		s.internalError(w, r, err)
		return
	}
	if n >= 30 {
		writeError(w, 429, "limit", "На сегодня доступно 30 рейтинговых партий. Обычные игры без ограничений.")
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO arcade_runs(id,user_id,seed,mode) VALUES($1,$2,$3,$4)`, id, uid, int64(seed), v.Mode); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 201, map[string]any{"id": id, "seed": seed, "mode": v.Mode, "rules": 1})
}
func (s *Server) arcadeFinish(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !validUUID(id) {
		writeError(w, 404, "run", "Партия не найдена")
		return
	}
	var v struct {
		Events []arcade.Event `json:"events"`
		Ticks  int            `json:"ticks"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }() //nolint:errcheck
	var seed int64
	var mode string
	var created time.Time
	var finished *time.Time
	var score *int
	err = tx.QueryRow(r.Context(), `SELECT seed,mode,created_at,finished_at,score FROM arcade_runs WHERE id=$1 AND user_id=$2 FOR UPDATE`, id, userIDFrom(r.Context())).Scan(&seed, &mode, &created, &finished, &score)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "run", "Партия не найдена")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if finished != nil {
		writeJSON(w, 200, map[string]any{"score": *score, "verified": true})
		return
	}
	if time.Since(created) > 7*24*time.Hour || v.Ticks < 0 || time.Duration(v.Ticks)*100*time.Millisecond > time.Since(created)+time.Second {
		writeError(w, 422, "replay", "Некорректное время партии")
		return
	}
	result, err := arcade.Replay(uint32(seed), mode, v.Events, v.Ticks)
	if err != nil {
		writeError(w, 422, "replay", "Запись партии не прошла проверку")
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE arcade_runs SET finished_at=now(),score=$2,lines=$3,ticks=$4,won=$5 WHERE id=$1`, id, result.Score, result.Lines, result.Ticks, result.Won); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"score": result.Score, "verified": true})
}
func (s *Server) arcadeRanking(w http.ResponseWriter, r *http.Request) {
	mode := r.URL.Query().Get("mode")
	if mode != "classic" && mode != "sprint" {
		writeError(w, 422, "mode", "Некорректный режим")
		return
	}
	var raw []byte
	err := s.store.Pool().QueryRow(r.Context(), `WITH best AS (SELECT u.username,r.score,r.ticks,r.mode,row_number() OVER(PARTITION BY r.user_id ORDER BY CASE WHEN r.mode='sprint' THEN r.ticks END ASC,r.score DESC,r.finished_at) AS n FROM arcade_runs r JOIN users u ON u.id=r.user_id WHERE r.mode=$1 AND NOT `+store.KnownMinorSQL+` AND r.finished_at IS NOT NULL AND u.deleted_at IS NULL AND u.banned_at IS NULL) SELECT jsonb_build_object('items',COALESCE(jsonb_agg(x),'[]')) FROM (SELECT username,score,ticks,mode FROM best WHERE n=1 ORDER BY CASE WHEN mode='sprint' THEN ticks END ASC,score DESC,username LIMIT 50)x`, mode).Scan(&raw)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, json.RawMessage(raw))
}
