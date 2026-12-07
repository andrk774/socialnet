package httpapi

import (
	"net/http"
	"slices"
	"socialnet/internal/auth"
	"strings"
	"time"
)

// API clients receive invalidation only. They fetch messages through the usual
// membership/privacy checks; a queued hub event cannot leak a removed chat.
func (s *Server) handleConnectionEvents(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	valid := func() bool {
		info, err := s.store.APITokenAuth(r.Context(), auth.HashRefreshToken(token))
		return err == nil && !info.Banned && info.Kind == "oauth" && info.UserID == userIDFrom(r.Context()) && slices.Contains(info.Scopes, "messages")
	}
	if !valid() {
		writeError(w, 401, "invalid_token", "OAuth authorization required")
		return
	}
	fl, ok := w.(http.Flusher)
	if !ok {
		w.WriteHeader(500)
		return
	}
	client := s.hub.Subscribe(userIDFrom(r.Context()))
	defer s.hub.Unsubscribe(client)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")
	write := func(data string) bool { _, err := w.Write([]byte(data)); fl.Flush(); return err == nil }
	if !write("event: change\ndata: {}\n\n") {
		return
	}
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case _, ok := <-client.Send:
			if !ok || !valid() || !write("event: change\ndata: {}\n\n") {
				return
			}
		case <-tick.C:
			if !valid() || !write(": heartbeat\n\n") {
				return
			}
		}
	}
}
