package httpapi

import (
	"context"
	"errors"
	"github.com/go-chi/chi/v5"
	"net/http"
	"socialnet/internal/store"
	"strings"
	"time"
	"unicode/utf8"
)

func (s *Server) handleAdminNotificationCount(w http.ResponseWriter, r *http.Request) {
	scope := adminScope(r.URL.Query())
	if !scope.Valid() {
		writeError(w, 422, "validation_failed", "Проверьте фильтры пользователей.")
		return
	}
	n, err := s.store.AdminNotificationRecipientCount(r.Context(), scope)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]int{"total": n})
}
func (s *Server) handleAdminNotificationBatch(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Scope     *store.AdminScope `json:"scope"`
		SendEmail bool              `json:"send_email"`
		RequestID string            `json:"request_id"`
		Kind      string            `json:"kind"`
		Body      string            `json:"body"`
		UserIDs   []int64           `json:"user_ids"`
		All       bool              `json:"all"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Body = strings.TrimSpace(req.Body)
	req.RequestID = strings.ToLower(req.RequestID)
	invalid := !validUUID(req.RequestID) || (req.Kind != "service" && req.Kind != "team") || req.Body == "" || utf8.RuneCountInString(req.Body) > 4000 || strings.ContainsRune(req.Body, 0) || len(req.UserIDs) > 10000 || (req.All && len(req.UserIDs) > 0) || (!req.All && len(req.UserIDs) == 0 && req.Scope == nil) || (req.Scope != nil && (req.All || len(req.UserIDs) > 0 || !req.Scope.Valid() || !req.Scope.Active()))
	for _, id := range req.UserIDs {
		if id <= 0 {
			invalid = true
		}
	}
	if invalid {
		writeError(w, 422, "validation_failed", "Выберите получателей, тип и текст уведомления (1–4000 символов).")
		return
	}
	b, err := s.store.QueueAdminNotifications(r.Context(), userIDFrom(r.Context()), req.RequestID, req.Kind, req.Body, req.UserIDs, req.All, req.SendEmail, req.Scope)
	if errors.Is(err, store.ErrConflict) {
		writeError(w, 409, "conflict", "Запрос уже принят с другим текстом или получателями.")
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "Один из выбранных аккаунтов недоступен или список получателей пуст.")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !b.Replayed {
		s.modLog(r, "queue_notification:"+req.Kind, "notification_batch", 0, nil, req.RequestID)
	}
	writeJSON(w, 202, b)
}
func (s *Server) handleAdminNotificationBatchStatus(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "request")
	if !validUUID(key) {
		writeError(w, 404, "not_found", "Рассылка не найдена")
		return
	}
	b, err := s.store.AdminNotificationBatch(r.Context(), userIDFrom(r.Context()), key)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "Рассылка не найдена")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, b)
}

func (s *Server) publishAdminNotification(ctx context.Context, id int64, receipt *store.AdminNotificationReceipt) {
	if receipt.Replayed {
		return
	}
	if msg, err := s.store.MessageByID(ctx, receipt.MessageID); err == nil {
		s.hub.Publish(id, "message", struct {
			*store.Message
			Silent bool `json:"silent"`
		}{msg, true})
	} else {
		s.log.Warn("admin notification message event unavailable", "message_id", receipt.MessageID)
	}
	if ns, err := s.store.Notifications(ctx, id, receipt.NotificationID+1, 1); err == nil && len(ns) == 1 && ns[0].ID == receipt.NotificationID {
		s.hub.Publish(id, "notification", ns[0])
		s.push(id, pushText(&ns[0]))
	} else {
		s.log.Warn("admin notification live event unavailable", "notification_id", receipt.NotificationID)
	}
}
func (s *Server) RunAdminNotificationsWorker(ctx context.Context) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			work, cancel := context.WithTimeout(ctx, 30*time.Second)
			deliveries, err := s.store.ProcessAdminNotificationBatch(work)
			if err == nil {
				for _, d := range deliveries {
					s.publishAdminNotification(work, d.Recipient, d.Receipt)
				}
			} else if ctx.Err() == nil {
				s.log.Warn("admin notification batch will retry", "error", err)
			}
			cancel()
		}
	}
}
