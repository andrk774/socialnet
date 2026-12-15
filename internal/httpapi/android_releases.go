package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"syscall"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"socialnet/internal/androidrelease"
	"socialnet/internal/antivirus"
)

func (s *Server) releases() androidrelease.Store {
	return androidrelease.Store{Dir: s.cfg.AndroidReleasesDir, Origin: strings.TrimRight(s.cfg.AppURL, "/"), Portal: s.cfg.AndroidCatalog,
		Pins: map[string]string{"debug": s.cfg.AndroidDebugCert, "release": s.cfg.AndroidReleaseCert}}
}

func releaseError(w http.ResponseWriter, err error) {
	var max *http.MaxBytesError
	switch {
	case errors.Is(err, androidrelease.ErrAPK):
		writeError(w, 422, "apk_invalid", "Нужен полный APK com.socialnet.mobile с номером и названием версии.")
	case errors.Is(err, androidrelease.ErrChannel):
		writeError(w, 422, "apk_channel", "APK предназначен для другого канала.")
	case errors.Is(err, androidrelease.ErrSigner):
		writeError(w, 422, "apk_signer", "Нет подходящей подписи APK. Используйте прежний ключ этого канала.")
	case errors.Is(err, androidrelease.ErrVersion):
		writeError(w, 409, "apk_version", "Код версии должен быть выше опубликованного.")
	case errors.Is(err, androidrelease.ErrStale):
		writeError(w, 409, "apk_stale", "Черновик изменился. Обновите страницу.")
	case errors.Is(err, androidrelease.ErrBusy):
		writeError(w, 409, "apk_busy", "Уже выполняется операция с APK.")
	case errors.Is(err, androidrelease.ErrPortal):
		writeError(w, 503, "apk_catalog", "Не удалось сверить версию с каталогом Mango.")
	case errors.Is(err, syscall.ENOSPC):
		writeError(w, 507, "apk_space", "Недостаточно свободного места для APK.")
	case errors.As(err, &max):
		writeError(w, 413, "scan_limit", antivirus.ErrTooLarge.Error())
	case errors.Is(err, antivirus.ErrRejected), errors.Is(err, antivirus.ErrTooLarge), errors.Is(err, antivirus.ErrUnavailable):
		antivirusError(w, err)
	default:
		writeError(w, 503, "apk_storage", "Не удалось сохранить или прочитать APK.")
	}
}
func (s *Server) androidStatus(w http.ResponseWriter, r *http.Request) {
	store := s.releases()
	status, err := store.Status(r.Context(), chi.URLParam(r, "channel"))
	if err != nil {
		releaseError(w, err)
		return
	}
	var rollout *androidRollout
	if status.Current != nil {
		local, err := store.Published(status.Current.Channel)
		if err != nil {
			releaseError(w, err)
			return
		}
		if local != nil && local.SHA == status.Current.SHA {
			rollout, err = s.androidRolloutStatus(r.Context(), local.SHA)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
		}
	}
	writeJSON(w, 200, map[string]any{"rollout": rollout, "current": status.Current, "draft": status.Draft, "ecosystem": store.Portal != ""})
}
func (s *Server) androidStage(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, antivirus.MaxBytes+(64<<10))
	reader, err := r.MultipartReader()
	if err != nil {
		writeError(w, 400, "apk_file", "Выберите APK.")
		return
	}
	part, err := reader.NextPart()
	if err != nil || part.FormName() != "file" || !strings.HasSuffix(strings.ToLower(part.FileName()), ".apk") {
		writeError(w, 400, "apk_file", "Выберите APK.")
		return
	}
	a, err := s.releases().Stage(r.Context(), chi.URLParam(r, "channel"), part)
	if err != nil {
		releaseError(w, err)
		return
	}
	writeJSON(w, 201, a)
}
func (s *Server) androidCommit(w http.ResponseWriter, r *http.Request) {
	var in struct {
		SHA     string `json:"sha256"`
		Notes   string `json:"notes"`
		Discard bool   `json:"discard"`
		Percent *int   `json:"percent"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	in.Notes = strings.TrimSpace(in.Notes)
	if !androidrelease.Digest.MatchString(in.SHA) || utf8.RuneCountInString(in.Notes) > 280 || (!in.Discard && in.Notes == "") {
		writeError(w, 400, "apk_notes", "Укажите описание до 280 символов и хеш проверенного файла.")
		return
	}
	percent := 100
	if in.Percent != nil {
		percent = *in.Percent
	}
	if percent < 0 || percent > 100 {
		writeError(w, 422, "apk_percent", "Укажите долю от 0 до 100 %.")
		return
	}
	store := s.releases()
	store.BeforePublish = func(ctx context.Context, a androidrelease.Release) error {
		_, err := s.store.Pool().Exec(ctx, `INSERT INTO android_rollouts(sha256,percent) VALUES ($1,$2)
      ON CONFLICT(sha256) DO UPDATE SET percent=$2,revision=android_rollouts.revision+1`, a.SHA, percent)
		return err
	}
	a, err := store.Commit(r.Context(), chi.URLParam(r, "channel"), in.SHA, in.Notes, in.Discard)
	if err != nil {
		releaseError(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"release": a, "published": !in.Discard})
}
func (s *Server) androidDownload(w http.ResponseWriter, r *http.Request) {
	store := s.releases()
	store.AllowDownload = s.allowAndroidDownload
	store.Serve(w, r, chi.URLParam(r, "file"))
}
