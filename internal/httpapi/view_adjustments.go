package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/store"
)

type viewCounter struct {
	Kind       string `json:"kind"`
	Target     string `json:"target"`
	Actual     int64  `json:"actual"`
	Adjustment int64  `json:"adjustment"`
	Displayed  int64  `json:"displayed"`
	Revision   int64  `json:"revision"`
}

// A clip is a short video attached to a post; both screens share its counter.
func (s *Server) handleViewAdjustment(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	actor := viewerFrom(ctx)
	kind, target := chi.URLParam(r, "kind"), strings.ToLower(chi.URLParam(r, "target"))
	countSQL := ""
	if kind == "post" {
		id, e := strconv.ParseInt(target, 10, 64)
		if e != nil || id <= 0 {
			writeError(w, 400, "invalid_target", "Укажите ID публикации")
			return
		}
		target = strconv.FormatInt(id, 10)
		_, e = s.store.PostForViewer(ctx, actor.ID, id)
		if errors.Is(e, store.ErrNotFound) {
			writeError(w, 404, "not_found", "Публикация недоступна")
			return
		}
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		countSQL = `SELECT count(*) FROM post_views WHERE post_id=$1::bigint`
	} else if kind == "video" || kind == "clip" {
		if !validUUID(target) {
			writeError(w, 400, "invalid_target", "Укажите ID видео")
			return
		}
		v, e := s.store.Video(ctx, target)
		if errors.Is(e, store.ErrNotFound) {
			writeError(w, 404, "not_found", "Видео недоступно")
			return
		}
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		visible, e := s.videoVisible(ctx, actor.ID, v)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if !visible || v.Status != "ready" || (kind == "clip" && (v.DurationSec == nil || *v.DurationSec < 1 || *v.DurationSec > 180)) {
			writeError(w, 404, "not_found", "Видео недоступно или не является клипом")
			return
		}
		kind = "video"
		countSQL = `SELECT count(*) FROM video_views WHERE video_id=$1::uuid`
	} else {
		writeError(w, 400, "invalid_kind", "Выберите публикацию, видео или клип")
		return
	}
	result := viewCounter{Kind: kind, Target: target}
	if r.Method == http.MethodGet {
		if e := s.store.Pool().QueryRow(ctx, countSQL, target).Scan(&result.Actual); e != nil {
			s.internalError(w, r, e)
			return
		}
		e := s.store.Pool().QueryRow(ctx, `SELECT adjustment,revision FROM view_adjustments WHERE kind=$1 AND target=$2`, kind, target).Scan(&result.Adjustment, &result.Revision)
		if e != nil && !errors.Is(e, pgx.ErrNoRows) {
			s.internalError(w, r, e)
			return
		}
		result.Displayed = max(0, result.Actual+result.Adjustment)
		writeJSON(w, 200, result)
		return
	}
	var req struct {
		Adjustment *int64 `json:"adjustment"`
		Revision   *int64 `json:"revision"`
		Reason     string `json:"reason"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	if req.Adjustment == nil || req.Revision == nil || *req.Revision < 0 || *req.Adjustment < -1000000000 || *req.Adjustment > 1000000000 || utf8.RuneCountInString(req.Reason) < 10 || utf8.RuneCountInString(req.Reason) > 1000 || strings.ContainsRune(req.Reason, 0) {
		writeError(w, 422, "validation", "Корректировка — целое число от −1 млрд до 1 млрд; укажите версию и причину (10–1000 символов)")
		return
	}
	tx, e := s.store.Pool().Begin(ctx)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialize with permission changes and recheck authorization inside the commit.
	if _, e = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(83019245)`); e != nil {
		s.internalError(w, r, e)
		return
	}
	var allowed bool
	if e = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM staff_access a JOIN users u ON u.id=a.user_id WHERE a.user_id=$1 AND 'system.manage'=ANY(a.permissions) AND u.banned_at IS NULL AND u.deleted_at IS NULL)`, actor.ID).Scan(&allowed); e != nil {
		s.internalError(w, r, e)
		return
	}
	if !allowed {
		writeError(w, 403, "forbidden", "Полномочия изменились")
		return
	}
	if _, e = tx.Exec(ctx, `INSERT INTO view_adjustments(kind,target) VALUES($1,$2) ON CONFLICT DO NOTHING`, kind, target); e != nil {
		s.internalError(w, r, e)
		return
	}
	if e = tx.QueryRow(ctx, `SELECT adjustment,revision FROM view_adjustments WHERE kind=$1 AND target=$2 FOR UPDATE`, kind, target).Scan(&result.Adjustment, &result.Revision); e != nil {
		s.internalError(w, r, e)
		return
	}
	if result.Revision != *req.Revision {
		writeError(w, 409, "revision_conflict", "Счётчик уже изменён. Откройте его заново перед сохранением")
		return
	}
	previous := result.Adjustment
	if e = tx.QueryRow(ctx, countSQL, target).Scan(&result.Actual); e != nil {
		s.internalError(w, r, e)
		return
	}
	if _, e = tx.Exec(ctx, `UPDATE view_adjustments SET adjustment=$3,revision=revision+1,updated_by=$4,updated_at=now() WHERE kind=$1 AND target=$2`, kind, target, *req.Adjustment, actor.ID); e != nil {
		s.internalError(w, r, e)
		return
	}
	result.Adjustment = *req.Adjustment
	result.Revision++
	result.Displayed = max(0, result.Actual+result.Adjustment)
	details, _ := json.Marshal(map[string]any{"kind": kind, "target": target, "previous": previous, "adjustment": result.Adjustment, "actual": result.Actual, "displayed": result.Displayed, "reason": req.Reason, "revision": result.Revision})
	if e = s.store.AppendAuditTx(ctx, tx, store.AuditEntry{ActorID: actor.ID, ActorRole: actor.Role, Action: "views.adjust", Target: r.URL.Path, Details: details, Status: 200, IP: clientIP(r), UserAgent: r.UserAgent()}); e != nil {
		s.internalError(w, r, e)
		return
	}
	if e = tx.Commit(ctx); e != nil {
		s.internalError(w, r, e)
		return
	}
	writeJSON(w, 200, result)
}
