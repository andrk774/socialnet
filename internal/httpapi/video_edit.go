package httpapi

import (
	"crypto/sha256"
	"errors"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"socialnet/internal/av"
	"socialnet/internal/store"
)

func (s *Server) handleRetryVideo(w http.ResponseWriter, r *http.Request) {
	v, ok := s.video(w, r, true)
	if !ok {
		return
	}
	if v.Status != "failed" {
		writeError(w, 409, "not_failed", "video is not failed")
		return
	}
	src, err := s.avStore.SourcePath(v.ID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	format, err := av.SniffFile(src)
	if err != nil {
		writeError(w, 409, "source_missing", "Source unavailable. Upload the file again.")
		return
	}
	var changed int
	err = s.store.Pool().QueryRow(r.Context(), `WITH retried AS (UPDATE videos SET status='processing' WHERE id=$1 AND status='failed' AND created_at>now()-interval '7 days' RETURNING id), queued AS (INSERT INTO jobs(kind,payload) SELECT 'video_transcode',jsonb_build_object('video_id',id::text,'format',$2::text) FROM retried) SELECT count(*) FROM retried`, v.ID, format).Scan(&changed)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if changed == 0 {
		writeError(w, 409, "retry_expired", "Retry available for seven days; upload again.")
		return
	}
	writeJSON(w, 202, map[string]bool{"ok": true})
}

func (s *Server) handleEditVideoMedia(w http.ResponseWriter, r *http.Request) {
	v, ok := s.video(w, r, true)
	if !ok {
		return
	}
	if v.Status != "ready" || v.MP4URL == "" || v.DurationSec == nil {
		writeError(w, 409, "not_ready", "video must have a ready MP4 rendition")
		return
	}
	var req struct {
		Action       string  `json:"action"`
		AutoCaptions bool    `json:"auto_captions"`
		Start        float64 `json:"start"`
		End          float64 `json:"end"`
		Layout       string  `json:"layout"`
		Second       string  `json:"second_video"`
		Track        string  `json:"track"`
		MusicStart   float64 `json:"music_start"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	compose := req.Action == "compose"
	if (!compose && req.Action != "trim" && req.Action != "cover") || math.IsNaN(req.Start) || math.IsNaN(req.End) || req.Start < 0 || req.Start >= float64(*v.DurationSec) || ((compose || req.Action == "trim") && (req.End <= req.Start || req.End > float64(*v.DurationSec))) {
		writeError(w, 422, "invalid_range", "invalid media edit")
		return
	}
	mix := av.ClipMix{Layout: req.Layout, Second: req.Second, Music: req.Track, Start: req.Start, End: req.End, MusicStart: req.MusicStart}
	var second *store.Video
	if compose {
		if !mix.Valid() || (req.Second != "" && (!validUUID(req.Second) || req.Second == v.ID)) || (req.Track != "" && !validUUID(req.Track)) {
			writeError(w, 422, "invalid_mix", "Проверьте настройки клипа")
			return
		}
		if req.Second != "" {
			item, err := s.store.Video(r.Context(), req.Second)
			if err != nil && !errors.Is(err, store.ErrNotFound) {
				s.internalError(w, r, err)
				return
			}
			if item == nil || item.OwnerID != userIDFrom(r.Context()) || item.Status != "ready" || item.MP4URL == "" || item.DurationSec == nil || float64(*item.DurationSec) < req.End-req.Start {
				writeError(w, 422, "invalid_video", "Выберите свой готовый второй ролик нужной длины")
				return
			}
			second = item
		}
		if req.Track != "" {
			item, err := s.store.Track(r.Context(), userIDFrom(r.Context()), req.Track)
			if err != nil && !errors.Is(err, store.ErrNotFound) {
				s.internalError(w, r, err)
				return
			}
			if item == nil || item.Removed || float64(item.DurationSec) < req.MusicStart+(req.End-req.Start) {
				writeError(w, 422, "invalid_music", "Доступной длительности трека недостаточно")
				return
			}
		}
	}
	if req.AutoCaptions {
		settings, err := s.loadAI(r.Context())
		if err != nil || !captionProviderReady(settings) || (!settings.AllowUsers && !viewerFrom(r.Context()).Can("system.manage")) {
			writeError(w, 409, "captions_unavailable", "Распознавание речи недоступно. Снимите отметку или повторите позже.")
			return
		}
	}
	release, ok := s.acquireAV(w)
	if !ok {
		return
	}
	defer release()
	root, err := s.avStore.TempDir()
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	tmp, err := os.MkdirTemp(root, "video-edit-")
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = os.RemoveAll(tmp) }()
	input := filepath.Join(tmp, "input.mp4")
	if err = s.avStore.Fetch(r.Context(), "videos", v.ID, filepath.Base(v.MP4URL), input); err != nil {
		s.internalError(w, r, err)
		return
	}
	if req.Action == "cover" {
		err = av.PosterAt(r.Context(), input, filepath.Join(tmp, "poster.jpg"), req.Start)
		if err == nil {
			err = s.avStore.PutFile(r.Context(), "videos", v.ID, "poster.jpg", tmp)
		}
		if err != nil {
			writeError(w, 422, "edit_failed", "could not generate cover")
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	output := filepath.Join(tmp, "clip.mp4")
	title, audience := cleanText(v.Title+" (фрагмент)", 200), v.Audience
	if compose {
		title, audience = cleanText(v.Title+" (клип)", 200), "only_me"
		if second != nil {
			mix.Second = filepath.Join(tmp, "second.mp4")
			if err = s.avStore.Fetch(r.Context(), "videos", second.ID, filepath.Base(second.MP4URL), mix.Second); err != nil {
				s.internalError(w, r, err)
				return
			}
		}
		if req.Track != "" {
			mix.Music = filepath.Join(tmp, "music.mp3")
			if err = s.avStore.Fetch(r.Context(), "tracks", req.Track, "audio.mp3", mix.Music); err != nil {
				s.internalError(w, r, err)
				return
			}
		}
		err = av.ComposeClip(r.Context(), input, output, mix)
	} else {
		err = av.TrimVideo(r.Context(), input, output, req.Start, req.End)
	}
	if err != nil {
		writeError(w, 422, "edit_failed", "Не удалось создать фрагмент")
		return
	}
	f, err := os.Open(output) // #nosec G304 -- output is a fixed filename inside the server-created temporary transcoding directory.
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	hash := sha256.New()
	_, err = io.Copy(hash, f)
	_ = f.Close()
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	id := av.NewID()
	dst, err := s.avStore.SourcePath(id)
	if err == nil {
		err = os.Rename(output, dst)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	err = s.store.CreateVideo(r.Context(), store.NewVideo{ID: id, OwnerID: userIDFrom(r.Context()), Title: title, Description: v.Description, SourceSHA: hash.Sum(nil), Format: "mov", Audience: audience, AutoCaptions: req.AutoCaptions})
	if err != nil {
		_ = os.Remove(dst)
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 202, map[string]any{"id": id, "status": "processing"})
}
