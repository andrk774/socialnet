package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"socialnet/internal/store"
	"socialnet/internal/yookassa"
)

func (s *Server) financeOrder(w http.ResponseWriter, r *http.Request) (*store.Payment, merchant, bool) {
	id := chi.URLParam(r, "pid")
	var uid int64
	if !validUUID(id) {
		writeError(w, 404, "not_found", "Заказ не найден.")
		return nil, merchant{}, false
	}
	err := s.store.Pool().QueryRow(r.Context(), `SELECT user_id FROM payments WHERE id=$1`, id).Scan(&uid)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Заказ не найден.")
		return nil, merchant{}, false
	}
	if err != nil {
		s.internalError(w, r, err)
		return nil, merchant{}, false
	}
	p, err := s.store.OwnPayment(r.Context(), uid, id)
	if err != nil {
		s.internalError(w, r, err)
		return nil, merchant{}, false
	}
	if p.ProviderPaymentID == nil {
		writeError(w, 409, "not_created", "ЮKassa не подтвердила создание заказа.")
		return nil, merchant{}, false
	}
	m, ok := s.merchantFor(w, r, false)
	return p, m, ok
}

func (s *Server) handleFinanceSync(w http.ResponseWriter, r *http.Request) {
	p, m, ok := s.financeOrder(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if err := s.syncPayment(ctx, m, p, "manual"); err != nil {
		writeError(w, 502, "unconfirmed", "Не удалось подтвердить состояние платежа в ЮKassa.")
		return
	}
	var refID string
	err := s.store.Pool().QueryRow(ctx, `SELECT COALESCE(provider_id,'') FROM finance_refunds WHERE payment_id=$1 AND state IN ('pending','submitting')`, p.ID).Scan(&refID)
	if err == nil {
		if refID == "" {
			writeError(w, 409, "pending", "Нет ответа на запрос возврата. Проверьте его в кабинете ЮKassa перед любыми действиями.")
			return
		}
		if err = s.applyRefund(ctx, m, refID, false); err != nil {
			writeError(w, 502, "unconfirmed", "Не удалось проверить возврат.")
			return
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) cancelRefund(ctx context.Context, ref *yookassa.Refund) error {
	var id string
	err := s.store.Pool().QueryRow(ctx, `UPDATE finance_refunds f SET state='canceled' FROM payments p
 WHERE f.payment_id=p.id AND f.provider_id=$1 AND p.provider_payment_id=$2 AND f.state='pending' RETURNING f.payment_id::text`, ref.ID, ref.PaymentID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err == nil {
		s.financeEvent(ctx, id, "refund", "canceled")
	}
	return err
}

// Accept one explicit, full remaining refund at a time. No retries with a new
// key after an ambiguous transport failure. A verified callback may arrive first.
func (s *Server) handleFinanceRefund(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Confirm string `json:"confirm_id"`
		Amount  int64  `json:"amount_kopecks"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Amount <= 0 || req.Confirm != chi.URLParam(r, "pid") {
		writeError(w, 422, "confirm", "Введите полный номер заказа и проверьте сумму.")
		return
	}
	p, m, ok := s.financeOrder(w, r)
	if !ok {
		return
	}
	if !m.managed || p.AmountKopecks-p.RefundedKopecks != req.Amount || (p.Status != "succeeded" && p.Status != "partially_refunded") {
		writeError(w, 409, "unavailable", "Проверьте сумму, настройки магазина и статус заказа.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	if err := s.syncPayment(ctx, m, p, "manual"); err != nil {
		writeError(w, 502, "unconfirmed", "Не удалось сверить платёж.")
		return
	}
	tx, err := s.lockCheckout(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var email, key string
	var vat, tax int
	err = tx.QueryRow(ctx, `SELECT p.receipt_email,p.receipt_vat_code,p.receipt_tax_system_code
 FROM payments p,checkout_settings c WHERE p.id=$1 AND p.status IN ('succeeded','partially_refunded')
 AND p.amount_kopecks-p.refunded_kopecks=$2 AND p.receipt_vat_code IS NOT NULL
 AND c.version=$3 AND c.shop_active AND NOT c.is_test AND c.receipts_enabled FOR UPDATE OF p`, p.ID, req.Amount, m.version).Scan(&email, &vat, &tax)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "unavailable", "Проверьте состояние заказа, магазина и исходного чека.")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	err = tx.QueryRow(ctx, `INSERT INTO finance_refunds(payment_id,actor_id,amount_kopecks) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING request_id::text`, p.ID, userIDFrom(ctx), req.Amount).Scan(&key)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "pending", "Возврат уже отправлен. Сверьте его статус.")
		return
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.financeEvent(ctx, p.ID, "refund", "submitting")
	a := yookassa.RUB(req.Amount)
	receipt := yookassa.Receipt{TaxSystemCode: tax, Items: []yookassa.ReceiptItem{{
		Description: fmt.Sprintf("Внутренняя валюта Socialnet, %d монет", p.Coins),
		Quantity:    "1.00", Amount: a, VATCode: vat, PaymentMode: "full_payment", PaymentSubject: "service", Measure: "piece",
	}}}
	receipt.Customer.Email = email
	ref, err := m.client.CreateRefund(ctx, yookassa.RefundRequest{PaymentID: *p.ProviderPaymentID, Amount: a, Receipt: receipt}, key)
	// Persist the result even when the operator closes the browser.
	record, done := context.WithTimeout(context.WithoutCancel(ctx), 12*time.Second)
	defer done()
	if err != nil || ref == nil || ref.ID == "" || ref.PaymentID != *p.ProviderPaymentID || ref.Amount != a {
		var e *yookassa.APIError
		if errors.As(err, &e) && (e.Status == 400 || e.Status == 401 || e.Status == 403 || e.Status == 404) {
			_, _ = s.store.Pool().Exec(record, `UPDATE finance_refunds SET state='canceled' WHERE request_id=$1 AND state='submitting'`, key)
		}
		s.financeEvent(record, p.ID, "refund", "error")
		writeError(w, 502, "unconfirmed", "Возврат не подтверждён. Проверьте заказ в ЮKassa.")
		return
	}
	_, err = s.store.Pool().Exec(record, `UPDATE finance_refunds SET provider_id=$1,state='pending' WHERE request_id=$2 AND state='submitting'`, ref.ID, key)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if ref.Status == "pending" {
		s.financeEvent(record, p.ID, "refund", "pending")
	} else if err = s.applyRefund(record, m, ref.ID, false); err != nil {
		s.financeEvent(record, p.ID, "refund", "unavailable")
		writeError(w, 502, "pending", "Запрос отправлен. Сверьте статус возврата позже.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
