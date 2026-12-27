package httpapi

import (
	"net/http"
	"strconv"
	"time"
)

// A read-only demo. Neither endpoint creates a purchase, credit, reservation or claim.
type coinPromotion struct {
	Demo        bool      `json:"demo"`
	Version     string    `json:"version"`
	StartsAt    time.Time `json:"starts_at"`
	EndsAt      time.Time `json:"ends_at"`
	Restriction string    `json:"restriction"`
	Amount      *int      `json:"amount,omitempty"`
}

func demoCoinTerms(now time.Time, profile int64, verified bool) coinPromotion {
	start := now.UTC().Truncate(24 * time.Hour)
	rule := coinPromotion{
		Demo:     true,
		Version:  "daily-demo-v1/" + start.Format("2006-01-02") + "/" + strconv.FormatInt(profile, 10),
		StartsAt: start, EndsAt: start.AddDate(0, 0, 1),
		Restriction: "Пример для одного профиля с подтверждённой почтой за сутки по UTC. Повторный просмотр не увеличивает сумму.",
	}
	if verified {
		amount := 25
		rule.Amount = &amount
	}
	return rule
}

func (s *Server) handleCoinPromotion(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	id := userIDFrom(r.Context())
	var verified bool
	if err := s.store.Pool().QueryRow(r.Context(), `SELECT email_verified_at IS NOT NULL FROM users WHERE id=$1 AND banned_at IS NULL`, id).Scan(&verified); err != nil {
		s.internalError(w, r, err)
		return
	}
	terms := demoCoinTerms(time.Now(), id, verified)
	if r.Method == http.MethodPost {
		var req struct {
			Version string `json:"version"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Version != terms.Version || terms.Amount == nil {
			writeError(w, http.StatusConflict, "promotion_changed", "Обновите условия акции для этого профиля.")
			return
		}
	}
	writeJSON(w, http.StatusOK, terms)
}
