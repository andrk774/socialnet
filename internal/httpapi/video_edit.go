package httpapi

import (
	"crypto/sha256"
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
		Action string  `json:"action"`
		Start  float64 `json:"start"`
		End    float64 `json:"end"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if (req.Action != "trim" && req.Action != "cover") || math.IsNaN(req.Start) || math.IsNaN(req.End) || req.Start < 0 || req.Start >= float64(*v.DurationSec) || (req.Action == "trim" && (req.End <= req.Start || req.End > float64(*v.DurationSec))) {
		writeError(w, 422, "invalid_range", "invalid media edit")
		return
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
	if err = av.TrimVideo(r.Context(), input, output, req.Start, req.End); err != nil {
		writeError(w, 422, "edit_failed", "could not trim video")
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
	err = s.store.CreateVideo(r.Context(), store.NewVideo{ID: id, OwnerID: userIDFrom(r.Context()), Title: v.Title + " (фрагмент)", Description: v.Description, SourceSHA: hash.Sum(nil), Format: "mov", Audience: v.Audience})
	if err != nil {
		_ = os.Remove(dst)
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 202, map[string]any{"id": id, "status": "processing"})
}
