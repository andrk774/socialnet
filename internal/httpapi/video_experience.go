package httpapi

import (
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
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
		_, err = pool.Exec(ctx, `WITH changed AS (
            UPDATE videos SET audience=$2 WHERE id=$1 AND owner_id=$3 RETURNING id
        ) UPDATE post_videos pv SET studio_guard=false FROM posts p, changed v
          WHERE pv.post_id=p.id AND pv.video_id=v.id AND pv.studio_guard AND p.deleted_at IS NOT NULL`, id, req.Audience, me)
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
		var revision int64
		err = pool.QueryRow(ctx, `SELECT COALESCE((SELECT position_sec FROM video_progress WHERE user_id=$1 AND video_id=$2),0),COALESCE((SELECT content FROM video_captions WHERE video_id=$2),''),
            COALESCE((SELECT (EXTRACT(epoch FROM updated_at)*1000000)::bigint FROM video_captions WHERE video_id=$2),0)`, me, id).Scan(&position, &captions, &revision)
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
		writeJSON(w, 200, map[string]any{"position": position, "captions": captions, "captions_revision": revision, "caption_status": captionState, "caption_retry": retry && v.OwnerID == me, "publication": publication, "video": v, "can_edit": v.OwnerID == me})
		return
	}
	if strings.HasSuffix(r.URL.Path, "/captions") {
		if v.OwnerID != me {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
		var req struct {
			Content  string `json:"content"`
			Revision *int64 `json:"revision"`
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
		// With a revision, concurrent edits from other tabs cannot replace a newer track.
		var revision int64
		err = tx.QueryRow(ctx, `INSERT INTO video_captions(video_id,content)
            SELECT $1::uuid, $2::text WHERE $3::bigint IS NULL OR $3=0
              OR EXISTS (SELECT 1 FROM video_captions WHERE video_id=$1)
            ON CONFLICT(video_id) DO UPDATE SET content=$2,source='author',
              updated_at=GREATEST(clock_timestamp(),video_captions.updated_at+interval '1 microsecond')
            WHERE $3::bigint IS NULL OR (EXTRACT(epoch FROM video_captions.updated_at)*1000000)::bigint=$3
            RETURNING (EXTRACT(epoch FROM updated_at)*1000000)::bigint`, id, req.Content, req.Revision).Scan(&revision)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, http.StatusConflict, "captions_changed", "Субтитры уже изменены. Обновите редактор перед сохранением.")
			return
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err == nil {
			writeJSON(w, 200, map[string]any{"ok": true, "revision": revision})
			return
		}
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
