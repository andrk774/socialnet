package httpapi

import (
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleVideoFeed(w http.ResponseWriter, r *http.Request) {
	mode := r.URL.Query().Get("mode")
	if mode == "" {
		mode = "all"
	}
	q, topic := strings.TrimSpace(r.URL.Query().Get("q")), strings.ToLower(strings.TrimSpace(r.URL.Query().Get("topic")))
	author := int64(0)
	var err error
	if raw := r.URL.Query().Get("author"); raw != "" {
		author, err = strconv.ParseInt(raw, 10, 64)
		if author <= 0 {
			err = strconv.ErrSyntax
		}
	}
	if err != nil || (mode != "all" && mode != "subscriptions" && mode != "saved" && mode != "recommended") || utf8.RuneCountInString(q) > 64 || utf8.RuneCountInString(topic) > 64 {
		writeError(w, 422, "validation", "Некорректные параметры видео")
		return
	}
	p := pageParams(r)
	items, err := s.store.VideoFeed(r.Context(), userIDFrom(r.Context()), p.Before, p.Limit, mode, q, topic, author)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	result := list(items, p.Limit, postCursor)
	// Ranking changes the order but not the boundary of a chronological page.
	if mode == "recommended" && result.NextCursor != nil {
		for _, post := range items {
			*result.NextCursor = min(*result.NextCursor, post.ID)
		}
	}
	writeJSON(w, 200, result)
}

func (s *Server) handleSavedVideo(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "vid")
	if !validUUID(id) {
		writeError(w, 404, "not_found", "Видео не найдено")
		return
	}
	me := userIDFrom(r.Context())
	pool := s.store.Pool()
	ctx := r.Context()
	if r.Method == http.MethodGet {
		var saved bool
		err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM saved_videos WHERE user_id=$1 AND video_id=$2) FROM videos WHERE id=$2 AND status='ready' AND video_visible_to($1,id)`, me, id).Scan(&saved)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "Видео недоступно")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"saved": saved})
		return
	}
	if r.Method == http.MethodDelete {
		if _, err := pool.Exec(ctx, `DELETE FROM saved_videos WHERE user_id=$1 AND video_id=$2`, me, id); err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
		return
	}
	tag, err := pool.Exec(ctx, `INSERT INTO saved_videos(user_id,video_id) SELECT $1,id FROM videos WHERE id=$2 AND status='ready' AND video_visible_to($1,id) ON CONFLICT(user_id,video_id) DO UPDATE SET created_at=saved_videos.created_at`, me, id)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Видео недоступно")
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handleDiscoverCommunities(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.DiscoverCommunities(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func (s *Server) handleNotificationMute(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	me := userIDFrom(r.Context())
	var kind string
	err := s.store.Pool().QueryRow(r.Context(), `SELECT type FROM notifications WHERE user_id=$1 AND id=$2`, me, id).Scan(&kind)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Уведомление не найдено")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !slices.Contains(notificationTypes, kind) {
		writeError(w, 422, "required_notification", "Этот тип служебных уведомлений нельзя отключить")
		return
	}
	_, err = s.store.Pool().Exec(r.Context(), `INSERT INTO notification_settings(user_id,muted_types) VALUES($1,ARRAY[$2]::text[]) ON CONFLICT(user_id) DO UPDATE SET muted_types=ARRAY(SELECT DISTINCT unnest(notification_settings.muted_types || EXCLUDED.muted_types))`, me, kind)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handleNotificationRemove(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	_, err := s.store.Pool().Exec(r.Context(), `DELETE FROM notifications WHERE user_id=$1 AND id=$2`, userIDFrom(r.Context()), id)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handleFeedDiscovery(w http.ResponseWriter, r *http.Request) {
	data, err := s.store.FeedDiscovery(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, data)
}
