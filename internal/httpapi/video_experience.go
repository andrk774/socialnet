package httpapi

import (
	"errors"
	"github.com/go-chi/chi/v5"
	"math"
	"net/http"
	"socialnet/internal/store"
	"strings"
)

func (s *Server) handleVideoHistory(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	pool := s.store.Pool()
	if r.Method == "DELETE" {
		_, err := pool.Exec(r.Context(), `WITH clear_clips AS (DELETE FROM clip_progress WHERE user_id=$1) DELETE FROM video_progress WHERE user_id=$1`, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
		return
	}
	rows, err := pool.Query(r.Context(), `SELECT video_id::text,position_sec FROM video_progress WHERE user_id=$1 AND video_visible_to($1,video_id) ORDER BY updated_at DESC LIMIT 100`, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	type entry struct {
		ID       string
		Position float64
	}
	entries := []entry{}
	for rows.Next() {
		var e entry
		if err = rows.Scan(&e.ID, &e.Position); err != nil {
			break
		}
		entries = append(entries, e)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := []map[string]any{}
	for _, e := range entries {
		v, err := s.store.Video(r.Context(), e.ID)
		if errors.Is(err, store.ErrNotFound) {
			continue
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		items = append(items, map[string]any{"video": v, "position": e.Position})
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func (s *Server) handleVideoExperience(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "vid")
	if !validUUID(id) {
		writeError(w, 404, "not_found", "video not found")
		return
	}
	me := userIDFrom(r.Context())
	ctx := r.Context()
	v, err := s.store.Video(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "video not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	allowed, err := s.videoVisible(ctx, me, v)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !allowed {
		writeError(w, 404, "not_found", "video not found")
		return
	}
	pool := s.store.Pool()
	if strings.HasSuffix(r.URL.Path, "/captions/retry") {
		if v.OwnerID != me {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
		config, e := s.loadAI(ctx)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if !captionProviderReady(config) || (!config.AllowUsers && !viewerFrom(ctx).Can("system.manage")) {
			writeError(w, 409, "captions_unavailable", "Автоматические субтитры сейчас недоступны")
			return
		}
		tag, e := pool.Exec(ctx, `UPDATE video_caption_jobs j SET state='queued',last_error='',available_at=now(),updated_at=now() WHERE video_id=$1 AND state='failed' AND attempts<3 AND audio_removed_at IS NULL AND NOT EXISTS(SELECT 1 FROM video_captions c WHERE c.video_id=j.video_id)`, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if tag.RowsAffected() != 1 {
			writeError(w, 409, "captions_retry_unavailable", "Повтор уже выполняется или недоступен. Можно добавить субтитры вручную.")
			return
		}
		writeJSON(w, 202, map[string]string{"state": "queued"})
		return
	}
	if strings.HasSuffix(r.URL.Path, "/audience") {
		if v.OwnerID != me {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
		var req struct {
			Audience string `json:"audience"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Audience != "everyone" && req.Audience != "friends" && req.Audience != "only_me" {
			writeError(w, 422, "invalid_audience", "invalid audience")
			return
		}
		_, err = pool.Exec(ctx, `UPDATE videos SET audience=$2 WHERE id=$1`, id, req.Audience)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	if r.Method == "GET" {
		var position float64
		var captions string
		err = pool.QueryRow(ctx, `SELECT COALESCE((SELECT position_sec FROM video_progress WHERE user_id=$1 AND video_id=$2),0),COALESCE((SELECT content FROM video_captions WHERE video_id=$2),'')`, me, id).Scan(&position, &captions)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		var captionState string
		var retry bool
		if err = pool.QueryRow(ctx, `SELECT COALESCE((SELECT CASE WHEN EXISTS(SELECT 1 FROM video_captions WHERE video_id=$1 AND source='author') THEN 'author' ELSE state END FROM video_caption_jobs WHERE video_id=$1),''),COALESCE((SELECT state='failed' AND attempts<3 AND audio_removed_at IS NULL AND NOT EXISTS(SELECT 1 FROM video_captions WHERE video_id=$1) FROM video_caption_jobs WHERE video_id=$1),false)`, id).Scan(&captionState, &retry); err != nil {
			s.internalError(w, r, err)
			return
		}
		publication, e := s.store.VideoPublication(ctx, me, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		writeJSON(w, 200, map[string]any{"position": position, "captions": captions, "caption_status": captionState, "caption_retry": retry && v.OwnerID == me, "publication": publication, "video": v, "can_edit": v.OwnerID == me})
		return
	}
	if strings.HasSuffix(r.URL.Path, "/captions") {
		if v.OwnerID != me {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
		var req struct {
			Content string `json:"content"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if len(req.Content) > 200000 || (req.Content != "" && !strings.HasPrefix(req.Content, "WEBVTT")) {
			writeError(w, 422, "invalid_captions", "WebVTT up to 200 KB required")
			return
		}
		tx, e := pool.Begin(ctx)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		if _, e = tx.Exec(ctx, `UPDATE video_caption_jobs SET state='author',updated_at=now() WHERE video_id=$1`, id); e != nil {
			s.internalError(w, r, e)
			return
		}
		if _, e = tx.Exec(ctx, `INSERT INTO video_captions(video_id,content) VALUES($1,$2) ON CONFLICT(video_id) DO UPDATE SET content=$2,source='author',updated_at=now()`, id, req.Content); e != nil {
			s.internalError(w, r, e)
			return
		}
		err = tx.Commit(ctx)
	} else {
		var req struct {
			Position float64 `json:"position"`
			Watched  float64 `json:"watched"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if v.DurationSec == nil || math.IsNaN(req.Position) || math.IsInf(req.Position, 0) || req.Position < 0 || req.Position > float64(*v.DurationSec)+1 || req.Watched < 0 || req.Watched > 30 {
			writeError(w, 422, "invalid_progress", "invalid playback progress")
			return
		}
		_, err = pool.Exec(ctx, `INSERT INTO video_progress(user_id,video_id,position_sec,max_position,watched_sec) VALUES($1,$2,$3,$3,LEAST($4::float8,$3::float8))
 ON CONFLICT(user_id,video_id) DO UPDATE SET position_sec=$3,max_position=GREATEST(video_progress.max_position,$3),
 watched_sec=video_progress.watched_sec+LEAST($4,GREATEST(0,EXTRACT(EPOCH FROM now()-video_progress.updated_at)),30),updated_at=now()`, me, id, req.Position, req.Watched)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}
