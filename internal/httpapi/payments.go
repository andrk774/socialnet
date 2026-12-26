package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"socialnet/internal/store"
	"socialnet/internal/yookassa"
)

type coinPackage struct {
	ID      string `json:"id"`
	Coins   int64  `json:"coins"`
	Kopecks int64  `json:"price_kopecks"`
	Price   string `json:"price"` // "99.00 ₽" — для показа
}

// Пакеты монет. Цена фиксируется в строке платежа в момент покупки.
var coinPackages = func() []coinPackage {
	ps := []coinPackage{{ID: "coins_100", Coins: 100, Kopecks: 9900}, {ID: "coins_550", Coins: 550, Kopecks: 49900},
		{ID: "coins_1200", Coins: 1200, Kopecks: 99900}}
	for i := range ps {
		ps[i].Price = yookassa.RUB(ps[i].Kopecks).Value + " ₽"
	}
	return ps
}()

func findPackage(id string) (coinPackage, bool) {
	for _, p := range coinPackages {
		if p.ID == id {
			return p, true
		}
	}
	return coinPackage{}, false
}

func (s *Server) handleCoinPackages(w http.ResponseWriter, r *http.Request) {
	c, err := s.checkoutConfig(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": coinPackages, "enabled": c.Enabled})
}

// Use the order reserved in the database at all three stages: before
// displaying the checkout link, during settlement and in finance reports.
func matchesOrder(p *store.Payment, payment *yookassa.Payment, live bool) bool {
	if payment == nil || payment.ID == "" || (live && payment.Test) ||
		(p.ProviderPaymentID != nil && *p.ProviderPaymentID != payment.ID) ||
		p.Currency != "RUB" || payment.Amount.Currency != p.Currency ||
		payment.Metadata["payment_id"] != p.ID ||
		payment.Metadata["user_id"] != strconv.FormatInt(p.UserID, 10) {
		return false
	}
	amount, err := yookassa.ParseKopecks(payment.Amount.Value)
	return err == nil && amount > 0 && amount == p.AmountKopecks
}

func validPaymentRedirect(payment *yookassa.Payment) bool {
	if payment == nil || payment.Status != "pending" || payment.Paid || payment.Confirmation == nil || payment.Confirmation.Type != "redirect" {
		return false
	}
	u, err := url.Parse(payment.Confirmation.ConfirmationURL)
	return err == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil
}

func (s *Server) handleCreatePurchase(w http.ResponseWriter, r *http.Request) {
	m, ok := s.merchantFor(w, r, true)
	if !ok {
		return
	}
	var req struct {
		PackageID string `json:"package_id"`
		RequestID string `json:"idempotency_key"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	header := r.Header.Get("Idempotency-Key")
	if req.RequestID == "" {
		req.RequestID = header
	}
	if len(r.Header.Values("Idempotency-Key")) > 1 || (header != "" && req.RequestID != header) || (req.RequestID != "" && !validUUID(req.RequestID)) {
		writeFieldErrors(w, 422, "validation_failed", "invalid input", map[string]string{"idempotency_key": "expected one UUID"})
		return
	}
	pkg, ok := findPackage(req.PackageID)
	if !ok {
		writeFieldErrors(w, http.StatusUnprocessableEntity, "validation_failed", "invalid input",
			map[string]string{"package_id": "unknown package"})
		return
	}
	me := userIDFrom(r.Context())
	if !s.walletLimiter.allow(strconv.FormatInt(me, 10)) {
		writeError(w, http.StatusTooManyRequests, "rate_limited", "too many wallet operations")
		return
	}
	user, err := s.store.UserByID(r.Context(), me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	// Чек по 54-ФЗ уходит на email: он должен быть подтверждён.
	if user.EmailVerifiedAt == nil {
		writeError(w, http.StatusForbidden, "email_unverified", "verify your email to receive the receipt")
		return
	}
	pay, err := s.store.CreatePayment(r.Context(), me, pkg.ID, pkg.Coins, pkg.Kopecks, user.Email, m.version, m.vat, m.tax, req.RequestID)
	if errors.Is(err, store.ErrIdempotencyReuse) {
		writeError(w, 409, "idempotency_reuse", "Этот ключ уже использован для другого заказа.")
		return
	}
	if errors.Is(err, store.ErrConflict) {
		writeError(w, 409, "checkout_changed", "Настройки оплаты изменились. Обновите страницу.")
		return
	}
	if errors.Is(err, store.ErrLimit) {
		writeError(w, http.StatusTooManyRequests, "too_many_pending", "finish or cancel your previous purchases first")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}

	if pay.Replayed {
		status := http.StatusOK
		if pay.Status == "created" {
			status = http.StatusAccepted
		}
		writeJSON(w, status, pay)
		return
	}

	item := yookassa.ReceiptItem{Description: fmt.Sprintf("Внутренняя валюта Socialnet, %d монет", pkg.Coins),
		Quantity: "1.00", Amount: yookassa.RUB(pkg.Kopecks), VATCode: m.vat,
		PaymentMode: "full_payment", PaymentSubject: "service", Measure: "piece"}
	receipt := &yookassa.Receipt{TaxSystemCode: m.tax, Items: []yookassa.ReceiptItem{item}}
	receipt.Customer.Email = user.Email
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	remote, err := m.client.CreatePayment(ctx, yookassa.CreateRequest{
		Amount: yookassa.RUB(pkg.Kopecks), Capture: true,
		Confirmation: yookassa.Confirmation{Type: "redirect", ReturnURL: s.cfg.AppURL + "/wallet?payment=" + pay.ID},
		Description:  fmt.Sprintf("%d монет, заказ %s", pkg.Coins, pay.ID),
		Metadata:     map[string]string{"payment_id": pay.ID, "user_id": strconv.FormatInt(me, 10)},
		Receipt:      receipt,
	}, pay.ID) // наш id — ключ идемпотентности: повтор запроса не создаст второй платёж
	if err == nil && (!matchesOrder(pay, remote, m.managed) || !validPaymentRedirect(remote)) {
		err = errors.New("invalid payment response or mode")
	}
	if err != nil {
		s.log.Warn("yookassa create payment", "err", err, "payment", pay.ID)
		_ = s.store.PaymentFailed(r.Context(), pay.ID, "provider_error")
		s.financeEvent(r.Context(), pay.ID, "payment", "error")
		writeError(w, http.StatusBadGateway, "payment_provider_error", "payment provider is unavailable, try again later")
		return
	}
	// A browser disconnect after provider acceptance must not lose the order link.
	persist, cancelPersist := context.WithTimeout(context.WithoutCancel(r.Context()), 4*time.Second)
	defer cancelPersist()
	if err := s.store.PaymentCreated(persist, pay.ID, remote.ID, remote.Confirmation.ConfirmationURL); err != nil {
		s.internalError(w, r, err)
		return
	}
	s.financeEvent(r.Context(), pay.ID, "payment", "pending")
	s.financeEvent(r.Context(), pay.ID, "receipt", remote.ReceiptRegistration)
	pay, err = s.store.OwnPayment(r.Context(), me, pay.ID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, pay)
}

// syncPayment сверяет платёж с ЮKassa и, если оплачен, начисляет монеты.
// Сумма, валюта и наш номер заказа в metadata должны совпасть — иначе
// это чужой или подменённый платёж.
func (s *Server) syncPayment(ctx context.Context, m merchant, p *store.Payment, event string) error {
	if (p.Status != "pending" && (!m.managed || event == "")) || p.ProviderPaymentID == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	remote, err := m.client.GetPayment(ctx, *p.ProviderPaymentID)
	if err != nil {
		s.financeEvent(ctx, p.ID, "payment", "unavailable")
		return err
	}
	if !matchesOrder(p, remote, m.managed) {
		s.financeEvent(ctx, p.ID, "payment", "mismatch")
		if remote != nil && m.managed && remote.Test {
			return errors.New("test payment refused for live shop")
		}
		s.log.Error("yookassa payment mismatch", "payment", p.ID)
		return errors.New("payment data mismatch")
	}
	if event == "manual" && p.Status != "pending" && (remote.Status != "succeeded" || !remote.Paid) {
		return errors.New("provider did not confirm paid order")
	}
	if (remote.Status == "succeeded" && !remote.Paid) || (remote.Status == "canceled" && remote.Paid) {
		return errors.New("inconsistent payment status")
	}
	s.financeEvent(ctx, p.ID, "receipt", remote.ReceiptRegistration)
	if m.managed {
		if event != "payment."+remote.Status {
			event = ""
		}
		s.recordProviderStatus(ctx, m.client.ShopID, event, remote.ReceiptRegistration)
	}
	if p.Status != "pending" {
		return nil
	}
	credited, err := s.store.SettlePayment(ctx, p.ID, remote.Status)
	if err != nil {
		return err
	}
	s.financeEvent(ctx, p.ID, "payment", remote.Status)
	if credited {
		s.m.business.Inc("coins_purchased")
		s.m.business.Add(uint64(p.Coins), "coins_purchased_amount")
		s.log.Info("coins purchased", "user_id", p.UserID, "coins", p.Coins, "payment", p.ID)
		s.hub.Publish(p.UserID, "payment", map[string]any{"id": p.ID, "status": "succeeded", "coins": p.Coins})
	}
	return nil
}

func (s *Server) handleGetPurchase(w http.ResponseWriter, r *http.Request) {
	m, ok := s.merchantFor(w, r, false)
	if !ok {
		return
	}
	id := chi.URLParam(r, "pid")
	if !validUUID(id) {
		writeError(w, http.StatusNotFound, "not_found", "payment not found")
		return
	}
	me := userIDFrom(r.Context())
	p, err := s.store.OwnPayment(r.Context(), me, id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "payment not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	// Пользователь вернулся со страницы оплаты раньше уведомления — проверим сами.
	if err := s.syncPayment(r.Context(), m, p, ""); err != nil {
		s.log.Warn("sync payment", "err", err, "payment", p.ID)
	} else if p, err = s.store.OwnPayment(r.Context(), me, id); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) handleMyPurchases(w http.ResponseWriter, r *http.Request) {
	list, err := s.store.MyPayments(r.Context(), userIDFrom(r.Context()), 50)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list})
}

// handleYooKassaWebhook. Уведомления ЮKassa не подписаны, поэтому:
// 1) принимаем только с её адресов; 2) содержимому не верим вовсе —
// берём из него лишь id и запрашиваем актуальный платёж через API.
func (s *Server) handleYooKassaWebhook(w http.ResponseWriter, r *http.Request) {
	m, ok := s.merchantFor(w, r, false)
	if !ok {
		return
	}
	if m.managed || s.cfg.YooKassaCheckIP {
		ip, err := netip.ParseAddr(clientIP(r))
		if err != nil || !yookassa.FromYooKassa(ip) {
			s.log.Warn("yookassa webhook from untrusted address", "ip", clientIP(r))
			writeError(w, http.StatusForbidden, "forbidden", "untrusted source")
			return
		}
	}
	var n yookassa.Notification
	if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&n); err != nil || n.Type != "notification" {
		writeError(w, http.StatusBadRequest, "bad_request", "not a notification")
		return
	}
	if n.Event == "refund.succeeded" {
		if err := s.applyRefund(r.Context(), m, n.Object.ID, true); err != nil {
			s.log.Warn("yookassa refund", "err", err, "refund", n.Object.ID)
			writeError(w, http.StatusBadGateway, "retry", "temporary error")
			return
		}
		w.WriteHeader(http.StatusOK)
		return
	}
	if !strings.HasPrefix(n.Event, "payment.") {
		w.WriteHeader(http.StatusOK) // прочие события нам не нужны
		return
	}
	p, err := s.store.PaymentByProviderID(r.Context(), n.Object.ID)
	if errors.Is(err, store.ErrNotFound) {
		w.WriteHeader(http.StatusOK) // не наш платёж — повторять бессмысленно
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if err := s.syncPayment(r.Context(), m, p, n.Event); err != nil {
		// не 200 — ЮKassa повторит уведомление
		s.log.Warn("yookassa webhook sync", "err", err, "payment", p.ID)
		writeError(w, http.StatusBadGateway, "retry", "temporary error")
		return
	}
	w.WriteHeader(http.StatusOK)
}

// applyRefund: содержимому уведомления не верим — берём возврат из API ЮKassa
// и сверяем с нашим платежом. Чужой платёж — тихо игнорируем (200).
func (s *Server) applyRefund(ctx context.Context, m merchant, refundID string, webhook bool) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	ref, err := m.client.GetRefund(ctx, refundID)
	if err != nil {
		return err
	}
	if ref.ID == refundID && ref.Status == "canceled" && ref.Amount.Currency == "RUB" {
		return s.cancelRefund(ctx, ref)
	}
	if ref.ID != refundID || ref.Status != "succeeded" || ref.Amount.Currency != "RUB" {
		return nil // не завершён или не тот — дождёмся настоящего уведомления
	}
	kop, err := yookassa.ParseKopecks(ref.Amount.Value)
	if err != nil {
		return err
	}
	res, err := s.store.ApplyRefund(ctx, ref.ID, ref.PaymentID, kop)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if errors.Is(err, store.ErrRefundMismatch) {
		s.log.Error("refund does not match payment", "refund", ref.ID, "payment", ref.PaymentID, "amount", ref.Amount.Value)
		return nil // повторы не помогут — разбирать вручную
	}
	if err != nil {
		return err
	}
	if m.managed && webhook {
		s.recordProviderStatus(ctx, m.client.ShopID, "refund.succeeded", "")
	}
	if _, err := s.store.Pool().Exec(ctx, `UPDATE finance_refunds SET state='succeeded',provider_id=$1 WHERE payment_id=$2 AND amount_kopecks=$3 AND (provider_id=$1 OR (provider_id IS NULL AND state='submitting'))`, ref.ID, res.PaymentID, kop); err != nil {
		return err
	}
	s.financeEvent(ctx, res.PaymentID, "refund", "succeeded")
	if !res.Replayed {
		s.m.business.Inc("payment_refunded")
		s.log.Info("payment refunded", "payment", res.PaymentID, "user_id", res.UserID, "coins", res.Coins, "debt", res.Debt)
		s.hub.Publish(res.UserID, "payment", map[string]any{"id": res.PaymentID, "status": "refunded", "coins": res.Coins})
	}
	return nil
}

// Only show statuses returned by the provider for a matching local order.
func (s *Server) recordProviderStatus(ctx context.Context, shop, event, receipt string) {
	if event != "payment.succeeded" && event != "payment.canceled" && event != "refund.succeeded" {
		event = ""
	}
	if receipt != "succeeded" && receipt != "canceled" && receipt != "pending" {
		receipt = ""
	}
	if event == "" && receipt == "" {
		return
	}
	_, err := s.store.Pool().Exec(ctx, `UPDATE checkout_settings SET
 last_event=COALESCE(NULLIF($2,''),last_event),last_event_at=CASE WHEN $2<>'' THEN now() ELSE last_event_at END,
 last_receipt=COALESCE(NULLIF($3,''),last_receipt),last_receipt_at=CASE WHEN $3<>'' THEN now() ELSE last_receipt_at END
 WHERE shop_id=$1`, shop, event, receipt)
	if err != nil {
		s.log.Warn("record checkout status", "err", err)
	}
}
