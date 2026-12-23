package httpapi

import (
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"
)

type recommendationPolicy struct {
	Mode     string `json:"mode"`
	Rollout  int    `json:"rollout"`
	Revision int64  `json:"revision"`
}

func (p recommendationPolicy) valid() bool {
	if p.Rollout < 0 || p.Rollout > 100 || p.Revision < 1 {
		return false
	}
	switch p.Mode {
	case "balanced":
		return p.Rollout == 0
	case "recent", "diverse":
		return true
	default:
		return false
	}
}

func (s *Server) handleRecommendationPolicy(w http.ResponseWriter, r *http.Request) {
	var p recommendationPolicy
	var row pgx.Row
	if r.Method == http.MethodPut {
		if !decodeJSON(w, r, &p) {
			return
		}
		if !p.valid() {
			writeError(w, 422, "invalid_policy", "Проверьте вариант, процент аудитории и версию настроек")
			return
		}
		row = s.store.Pool().QueryRow(r.Context(), `
   UPDATE recommendation_policy SET mode=$1,rollout=$2,revision=revision+1
   WHERE singleton AND revision=$3 RETURNING mode,rollout,revision`, p.Mode, p.Rollout, p.Revision)
	} else {
		row = s.store.Pool().QueryRow(r.Context(), `SELECT mode,rollout,revision FROM recommendation_policy WHERE singleton`)
	}
	if err := row.Scan(&p.Mode, &p.Rollout, &p.Revision); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 409, "stale_policy", "Настройки уже изменены. Загрузите текущую версию.")
			return
		}
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, p)
}
