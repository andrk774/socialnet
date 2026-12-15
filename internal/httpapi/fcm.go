package httpapi

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"socialnet/internal/fcm"
	"socialnet/internal/store"
	"strconv"
	"strings"
	"time"
)

type fcmRegistration struct {
	Token   string `json:"token"`
	Binding string `json:"binding"`
}

func validFCMRegistration(r fcmRegistration) bool {
	return regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`).MatchString(r.Binding) && len(r.Token) >= 20 && len(r.Token) <= 4096 && !strings.ContainsAny(r.Token, " \r\n\t")
}
func (s *Server) handleFCMRegister(w http.ResponseWriter, r *http.Request) {
	var req fcmRegistration
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validFCMRegistration(req) {
		writeError(w, 400, "invalid_input", "invalid push registration")
		return
	}
	err := s.store.SaveFCMDevice(r.Context(), userIDFrom(r.Context()), req.Token, req.Binding)
	if errors.Is(err, store.ErrConflict) {
		writeError(w, 409, "conflict", "token belongs to another account")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"registered": true, "user_id": userIDFrom(r.Context()), "sender_configured": s.fcm != nil})
}
func (s *Server) handleFCMRemove(w http.ResponseWriter, r *http.Request) {
	var req fcmRegistration
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validFCMRegistration(req) {
		writeError(w, 400, "invalid_input", "invalid push registration")
		return
	}
	if err := s.store.DeleteFCMDevice(r.Context(), userIDFrom(r.Context()), req.Token, req.Binding); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}
func (s *Server) handleFCMTest(w http.ResponseWriter, r *http.Request) {
	if s.fcm == nil {
		writeError(w, 503, "fcm_not_configured", "Firebase sender is not configured")
		return
	}
	var req fcmRegistration
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validFCMRegistration(req) {
		writeError(w, 400, "invalid_input", "invalid push registration")
		return
	}
	user := userIDFrom(r.Context())
	devices, err := s.store.FCMDevices(r.Context(), user)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	for _, d := range devices {
		if d.Token == req.Token && d.Binding == req.Binding {
			// Test targets this user's own device only, with an independent rate limit.
			if !s.fcmLimiter.allow(strconv.FormatInt(user, 10)) {
				writeError(w, 429, "rate_limited", "try later")
				return
			}
			id, err := s.fcm.Send(r.Context(), d.Token, d.Binding, strconv.FormatInt(user, 10))
			if err != nil {
				writeError(w, 502, "fcm_send_failed", "Firebase did not accept the message")
				return
			}
			writeJSON(w, 200, map[string]string{"status": "accepted", "message_id": id})
			return
		}
	}
	writeError(w, 404, "not_found", "device not registered")
}
func (s *Server) pushFCM(ctx context.Context, user int64) {
	if s.fcm == nil {
		return
	}
	s.deliverFCM(ctx, user, s.fcm.Send)
}

func (s *Server) pushCall(user int64) {
	if s.fcm == nil {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		settings, err := s.store.NotificationSettings(ctx, user)
		if err != nil || !settings.PushEnabled || inQuietHours(settings, time.Now()) ||
			slices.Contains(settings.MutedTypes, "call") || slices.Contains(settings.MutedTypes, "message") {
			return
		}
		s.deliverFCM(ctx, user, s.fcm.SendCall)
	}()
}

func (s *Server) deliverFCM(ctx context.Context, user int64, send func(context.Context, string, string, string) (string, error)) {
	devices, err := s.store.FCMDevices(ctx, user)
	if err != nil {
		s.log.Warn("FCM device lookup failed")
		return
	}
	for _, d := range devices {
		_, err = send(ctx, d.Token, d.Binding, strconv.FormatInt(user, 10))
		if errors.Is(err, fcm.ErrUnregistered) {
			_ = s.store.DeleteFCMDevice(ctx, user, d.Token, d.Binding)
		} else if err != nil {
			s.log.Warn("FCM send failed", "error", err)
		}
	}
}
