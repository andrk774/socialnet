package httpapi

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"net/http"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
)

type exceptionEvent struct {
	Type      string   `json:"type"`
	Component string   `json:"component"`
	Frames    []string `json:"frames"`
}

var exceptionPart = regexp.MustCompile(`^/static/app/[a-zA-Z0-9_-]{1,80}\.js:[0-9]{1,8}:[0-9]{1,8}$`)

func (s *Server) recordException(r *http.Request, source string, event exceptionEvent) {
	// No request values, messages, arguments, user identifiers or full file paths.
	if len(event.Frames) > 12 {
		event.Frames = event.Frames[:12]
	}
	payload, _ := json.Marshal([]any{source, event.Type, event.Component, event.Frames})
	hash := sha256.Sum256(payload)
	frames, _ := json.Marshal(event.Frames)
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 250*time.Millisecond)
	defer cancel()
	_, err := s.store.Pool().Exec(ctx, `INSERT INTO error_groups(fingerprint,source,exception_type,component,frames)
 SELECT $1,$2,$3,$4,$5 WHERE EXISTS(SELECT 1 FROM error_groups WHERE fingerprint=$1) OR (SELECT count(*) FROM error_groups)<10000
 ON CONFLICT(fingerprint) DO UPDATE SET occurrences=error_groups.occurrences+1,last_seen=now(),resolved_at=NULL`, hex.EncodeToString(hash[:]), source, event.Type, event.Component, frames)
	if err != nil {
		s.log.Warn("exception tracker unavailable")
	}
}
func (s *Server) captureServerException(r *http.Request, err any) {
	pcs := make([]uintptr, 24)
	n := runtime.Callers(3, pcs)
	it := runtime.CallersFrames(pcs[:n])
	frames := []string{}
	for {
		f, more := it.Next()
		if strings.HasPrefix(f.Function, "socialnet/") {
			frames = append(frames, fmt.Sprintf("%s %s:%d", f.Function, filepath.Base(f.File), f.Line))
		}
		if !more || len(frames) >= 12 {
			break
		}
	}
	component := r.Method + " unmatched"
	if rc := chi.RouteContext(r.Context()); rc != nil && rc.RoutePattern() != "" {
		component = r.Method + " " + rc.RoutePattern()
	}
	s.recordException(r, "server", exceptionEvent{Type: fmt.Sprintf("%T", err), Component: component, Frames: frames})
}
func (s *Server) recoverExceptions(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if recovered := recover(); recovered != nil {
				if err, ok := recovered.(error); ok && errors.Is(err, http.ErrAbortHandler) {
					panic(recovered)
				}
				s.captureServerException(r, recovered)
				s.log.Error("request panic", "request_id", middleware.GetReqID(r.Context()))
				writeError(w, 500, "internal", "Внутренняя ошибка сервера")
			}
		}()
		next.ServeHTTP(w, r)
	})
}
func (s *Server) errorTrackerRoutes(r chi.Router) {
	r.With(limitMiddleware(s.limiter("error-events", .2, 5))).Post("/error-events", s.errorEvent)
	r.With(requirePermission("system.read")).Get("/error-groups", s.errorGroups)
	r.With(requirePermission("system.manage")).Post("/error-groups/{fingerprint}/resolve", s.errorResolve)
}
func (s *Server) errorEvent(w http.ResponseWriter, r *http.Request) {
	var e exceptionEvent
	if !decodeJSON(w, r, &e) {
		return
	}
	types := map[string]bool{"Error": true, "TypeError": true, "ReferenceError": true, "SyntaxError": true, "RangeError": true, "URIError": true, "UnhandledRejection": true}
	components := map[string]bool{"feed": true, "music": true, "messages": true, "video": true, "booking": true, "workflows": true, "other": true}
	if !types[e.Type] || !components[e.Component] || len(e.Frames) > 12 {
		writeError(w, 422, "validation", "Некорректное событие")
		return
	}
	for _, frame := range e.Frames {
		if !exceptionPart.MatchString(frame) {
			writeError(w, 422, "validation", "Некорректное место ошибки")
			return
		}
	}
	s.recordException(r, "web", e)
	w.WriteHeader(204)
}
func (s *Server) errorGroups(w http.ResponseWriter, r *http.Request) {
	var raw []byte
	e := s.store.Pool().QueryRow(r.Context(), `SELECT jsonb_build_object('items',COALESCE(jsonb_agg(x ORDER BY last_seen DESC),'[]')) FROM (SELECT * FROM error_groups ORDER BY last_seen DESC LIMIT 200)x`).Scan(&raw)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, json.RawMessage(raw))
}
func (s *Server) errorResolve(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "fingerprint")
	if len(id) != 64 {
		writeError(w, 404, "not_found", "Группа не найдена")
		return
	}
	tag, e := s.store.Pool().Exec(r.Context(), `UPDATE error_groups SET resolved_at=now() WHERE fingerprint=$1`, id)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Группа не найдена")
		return
	}
	w.WriteHeader(204)
}
