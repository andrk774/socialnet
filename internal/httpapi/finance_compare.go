package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"socialnet/internal/yookassa"
)

// Compare an explicit, bounded selection without settling payments or initiating refunds.
// The existing sync flow rechecks the provider independently before any credit.
func (s *Server) handleComparePending(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	var in struct {
		IDs []string `json:"ids"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	seen := map[string]bool{}
	for _, id := range in.IDs {
		key := strings.ToLower(id)
		if !validUUID(id) || seen[key] {
			writeError(w, 422, "bad_order", "Проверьте номера заказов")
			return
		}
		seen[key] = true
	}
	if len(in.IDs) == 0 || len(in.IDs) > 10 {
		writeError(w, 422, "batch_size", "Выберите от 1 до 10 заказов")
		return
	}
	m, ok := s.merchantFor(w, r, false)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	counts := map[string]int{"pending": 0, "paid": 0, "canceled": 0, "mismatch": 0, "unknown": 0, "changed": 0}
	for _, id := range in.IDs {
		if ctx.Err() != nil {
			counts["unknown"]++
			continue
		}
		var order, remoteID, currency string
		var amount int64
		err := s.store.Pool().QueryRow(ctx, `SELECT id::text,provider_payment_id,currency,amount_kopecks
            FROM payments WHERE id=$1 AND provider_payment_id IS NOT NULL AND status='pending'`, id).Scan(&order, &remoteID, &currency, &amount)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				counts["changed"]++
			} else {
				counts["unknown"]++
			}
			continue
		}
		remote, err := m.client.GetPayment(ctx, remoteID)
		if err != nil {
			counts["unknown"]++
			continue
		}
		value, err := yookassa.ParseKopecks(remote.Amount.Value)
		switch {
		case err != nil || remote.ID != remoteID || amount != value || remote.Amount.Currency != currency ||
			remote.Metadata["payment_id"] != order || m.managed && remote.Test:
			counts["mismatch"]++
		case remote.Status == "succeeded" && remote.Paid:
			counts["paid"]++
		case remote.Status == "canceled" && !remote.Paid:
			counts["canceled"]++
		case (remote.Status == "pending" || remote.Status == "waiting_for_capture") && !remote.Paid:
			counts["pending"]++
		default:
			counts["unknown"]++
		}
	}
	writeJSON(w, 200, counts)
}
