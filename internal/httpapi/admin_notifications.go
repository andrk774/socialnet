package httpapi

import (
	"errors"
	"net/http"
	"socialnet/internal/store"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleAdminNotification(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var req struct {
		SendEmail bool   `json:"send_email"`
		Kind      string `json:"kind"`
		Body      string `json:"body"`
		RequestID string `json:"request_id"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Body = strings.TrimSpace(req.Body)
	req.RequestID = strings.ToLower(req.RequestID)
	if (req.Kind != "service" && req.Kind != "team") || !validUUID(req.RequestID) || req.Body == "" || utf8.RuneCountInString(req.Body) > 4000 || strings.ContainsRune(req.Body, 0) {
		writeError(w, 422, "validation_failed", "Выберите тип уведомления и введите от 1 до 4000 символов.")
		return
	}
	receipt, err := s.store.SendAdminNotification(r.Context(), userIDFrom(r.Context()), id, req.RequestID, req.Kind, req.Body, req.SendEmail)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, 404, "not_found", "Пользователь недоступен для уведомлений.")
		return
	case errors.Is(err, store.ErrConflict):
		writeError(w, 409, "conflict", "Этот запрос уже отправлен с другим содержимым.")
		return
	case errors.Is(err, store.ErrAdminNotificationForbidden):
		writeError(w, 403, "forbidden", "Отправка доступна только администратору.")
		return
	case err != nil:
		s.internalError(w, r, err)
		return
	}
	if receipt.Replayed {
		writeJSON(w, 200, receipt)
		return
	}
	s.publishAdminNotification(r.Context(), id, receipt)
	s.modLog(r, "send_notification:"+req.Kind, "user", id, nil, "")
	writeJSON(w, 201, receipt)
}
