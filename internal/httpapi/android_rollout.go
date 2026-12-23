package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/androidrelease"
)

type androidRollout struct {
	Percent  int   `json:"percent"`
	Revision int64 `json:"revision"`
	Paused   bool  `json:"paused"`
	Reports  int   `json:"reports"`
	Crashes  int   `json:"crashes"`
}

func (s *Server) androidRolloutStatus(ctx context.Context, sha string) (*androidRollout, error) {
	var p androidRollout
	err := s.store.Pool().QueryRow(ctx, `SELECT COALESCE(r.percent,100), COALESCE(r.revision,1), COALESCE(r.paused,false),
   count(h.user_id),count(*) FILTER(WHERE h.crashed_at>now()-interval '24 hours')
   FROM (SELECT $1::text AS sha256) a LEFT JOIN android_rollouts r USING(sha256)
   LEFT JOIN android_release_health h ON h.sha256=a.sha256 AND h.reported_at>now()-interval '24 hours'
   GROUP BY r.percent,r.revision,r.paused`, sha).Scan(&p.Percent, &p.Revision, &p.Paused, &p.Reports, &p.Crashes)
	return &p, err
}

// The stable random bucket controls discovery, not authorization. APK URLs
// remain public for resuming downloads. A stop blocks both, including HEAD.
func (s *Server) allowAndroidDownload(r *http.Request, a androidrelease.Release, manifest bool) (bool, error) {
	var percent int
	var paused bool
	err := s.store.Pool().QueryRow(r.Context(), `SELECT percent,paused FROM android_rollouts WHERE sha256=$1`, a.SHA).Scan(&percent, &paused)
	if errors.Is(err, pgx.ErrNoRows) {
		return true, nil
	} // legacy full release
	if err != nil || paused || percent == 0 {
		return false, err
	}
	if !manifest || percent == 100 {
		return true, nil
	}
	raw := r.Header.Get("X-SocialNet-Rollout")
	bucket, err := strconv.Atoi(raw)
	return err == nil && strconv.Itoa(bucket) == raw && bucket >= 0 && bucket < percent, nil
}

func (s *Server) handleAndroidRollout(w http.ResponseWriter, r *http.Request) {
	var in struct {
		SHA      string `json:"sha256"`
		Percent  *int   `json:"percent"`
		Revision int64  `json:"revision"`
		Resume   bool   `json:"resume"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	if !androidrelease.Digest.MatchString(in.SHA) || in.Percent == nil || *in.Percent < 0 || *in.Percent > 100 || in.Revision < 1 || in.Resume && *in.Percent == 0 {
		writeError(w, 422, "apk_percent", "Укажите выпуск и долю от 0 до 100 %.")
		return
	}
	a, err := s.releases().Published(chi.URLParam(r, "channel"))
	if err != nil {
		releaseError(w, err)
		return
	}
	if a == nil || a.SHA != in.SHA {
		releaseError(w, androidrelease.ErrStale)
		return
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.store.Pool(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO android_rollouts(sha256) VALUES($1) ON CONFLICT DO NOTHING`, in.SHA); err != nil {
			return err
		}
		var next int64
		if err := tx.QueryRow(ctx, `UPDATE android_rollouts SET percent=$2,paused=false,revision=revision+1
        WHERE sha256=$1 AND revision=$3 AND paused=$4 RETURNING revision`, in.SHA, *in.Percent, in.Revision, in.Resume).Scan(&next); err != nil {
			return err
		}
		if in.Resume {
			_, err := tx.Exec(ctx, `DELETE FROM android_release_health WHERE sha256=$1`, in.SHA)
			return err
		}
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "apk_rollout_changed", "Состояние выпуска изменилось. Обновите страницу.")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleAndroidHealth(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Channel string `json:"channel"`
		Version int    `json:"versionCode"`
		Status  string `json:"status"`
		Consent bool   `json:"consent"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	if !androidrelease.Channel(in.Channel) || in.Version < 1 || !in.Consent || in.Status != "ok" && in.Status != "crash" {
		writeError(w, 422, "apk_health", "Проверьте канал, версию, статус и согласие.")
		return
	}
	a, err := s.releases().Published(in.Channel)
	if err != nil {
		releaseError(w, err)
		return
	}
	if a == nil || a.VersionCode != in.Version {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	ctx := r.Context()
	id := userIDFrom(ctx)
	if !s.msgLimiter.allow("apk:" + strconv.FormatInt(id, 10)) {
		writeError(w, 429, "rate_limited", "Повторите позже.")
		return
	}
	err = pgx.BeginFunc(ctx, s.store.Pool(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO android_rollouts(sha256) VALUES($1) ON CONFLICT DO NOTHING`, a.SHA); err != nil {
			return err
		}
		var paused bool
		if err := tx.QueryRow(ctx, `SELECT paused FROM android_rollouts WHERE sha256=$1 FOR UPDATE`, a.SHA).Scan(&paused); err != nil {
			return err
		}
		if paused {
			return nil
		}
		if _, err := tx.Exec(ctx, `DELETE FROM android_release_health WHERE reported_at<=now()-interval '24 hours'`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO android_release_health(sha256,user_id,crashed_at)
       SELECT $1,id,CASE WHEN $3 THEN now() END FROM users WHERE id=$2 AND deleted_at IS NULL
       ON CONFLICT (sha256,user_id) DO UPDATE SET reported_at=now(),
         crashed_at=COALESCE(EXCLUDED.crashed_at,android_release_health.crashed_at)`, a.SHA, id, in.Status == "crash"); err != nil {
			return err
		}
		// Distinct reporting accounts for this exact artifact. A healthy restart
		// does not erase a crash within the rolling observation window.
		_, err := tx.Exec(ctx, `UPDATE android_rollouts SET paused=true, revision=revision+1
      WHERE sha256=$1 AND EXISTS(SELECT 1 FROM android_release_health WHERE sha256=$1
        AND reported_at>now()-interval '24 hours'
        HAVING count(*)>=20 AND 4*count(*) FILTER(WHERE crashed_at>now()-interval '24 hours')>=count(*))`, a.SHA)
		return err
	})
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
