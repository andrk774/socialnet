package httpapi

import (
	"errors"
	"net/http"
	"os"
	"socialnet/internal/store"
	"strings"

	"github.com/go-chi/chi/v5"
	"socialnet/internal/media"
)

// Upload bytes rather than fetching a user-supplied URL on the server.
func (s *Server) handleUploadTrackCover(w http.ResponseWriter, r *http.Request) {
	t, ok := s.trackParam(w, r)
	if !ok {
		return
	}
	if t.UploaderID != userIDFrom(r.Context()) {
		writeError(w, http.StatusForbidden, "forbidden", "only the uploader can change a cover")
		return
	}
	release, ok := s.acquireAV(w)
	if !ok {
		return
	}
	defer release()
	up, ok := s.receiveUpload(w, r, 5<<20)
	if !ok {
		return
	}
	defer up.cleanup()
	f, err := os.Open(up.Path)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	cover, err := media.ProcessCoverVariants(f)
	_ = f.Close()
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, "bad_file", "cover must be a valid JPEG, PNG or GIF image")
		return
	}
	upgrade := up.Fields["upgrade_only"] == "true"
	if upgrade && t.HasCover && (t.CoverWidth == 0 || t.CoverHeight == 0) {
		t.CoverWidth, t.CoverHeight, err = s.avStore.CoverDimensions(r.Context(), t.ID, t.CoverVersion)
		if err != nil {
			writeError(w, http.StatusConflict, "cover_unverified", "Не удалось проверить текущую обложку. Она сохранена без изменений")
			return
		}
	}
	if upgrade && t.HasCover && (cover.Width < t.CoverWidth || cover.Height < t.CoverHeight || (cover.Width == t.CoverWidth && cover.Height == t.CoverHeight)) {
		writeError(w, http.StatusConflict, "cover_not_larger", "Текущая обложка сохранена: источник меньше или уже выполнено обновление")
		return
	}
	if err = s.avStore.SaveCover(r.Context(), t.ID, cover); err == nil {
		err = s.store.SetTrackCover(r.Context(), t.ID, t.UploaderID, cover.Version, cover.Width, cover.Height, upgrade, t.CoverVersion)
	}
	if upgrade && errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusConflict, "cover_not_larger", "Текущая обложка сохранена: источник меньше или уже выполнено обновление")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	updated, err := s.store.Track(r.Context(), t.UploaderID, t.ID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleServeTrackCover(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSuffix(strings.ToLower(chi.URLParam(r, "file")), ".jpg")
	if !validUUID(id) {
		http.NotFound(w, r)
		return
	}
	t, err := s.store.Track(r.Context(), 0, id)
	if err != nil || t.Removed || !t.HasCover {
		http.NotFound(w, r)
		return
	}
	name := "poster.jpg"
	if t.CoverVersion != "" {
		version := r.URL.Query().Get("v")
		if version != "" && version != t.CoverVersion {
			http.NotFound(w, r)
			return
		}
		size := r.URL.Query().Get("size")
		if size == "" {
			size = "large"
		}
		if size != "original" && size != "large" && size != "thumb" {
			http.NotFound(w, r)
			return
		}
		name = "cover-" + t.CoverVersion + "-" + size + ".jpg"
	}
	if r.URL.Query().Get("v") == "" {
		w.Header().Set("Cache-Control", "public, max-age=0, must-revalidate")
	}
	s.serveAVFile(w, r, "tracks", id, name, "image/jpeg")
}
