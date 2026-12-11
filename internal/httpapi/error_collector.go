package httpapi

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"
)

var errorTypePattern = regexp.MustCompile(`^[A-Za-z0-9_.$*]{1,120}$`)
var errorFramePattern = regexp.MustCompile(`^(?:(?:com\.mango\.|com\.socialnet\.|ru\.mangoecosystem\.|github\.com/andrk774/cloudbox/|socialnet/)[A-Za-z0-9_.$/<>@:-]{1,220}|/(?:static|web)/[A-Za-z0-9_./-]{1,120}\.js:[0-9]{1,8}:[0-9]{1,8}|package:cloudbox/[A-Za-z0-9_./-]{1,120}\.dart:[0-9]{1,8}:[0-9]{1,8})$`)
var errorComponents = map[string]bool{"api": true, "web": true, "android": true, "background": true, "docs": true, "forms": true, "attachments": true, "notifications": true, "sync": true, "other": true}

func androidDiagnosticEvent(body string) (exceptionEvent, bool) {
	event := exceptionEvent{Component: "android", Frames: []string{}}
	if !strings.HasPrefix(body, "SocialNet Android ") {
		return event, false
	}
	for _, line := range strings.Split(body, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "Тип: ") {
			if event.Type != "" {
				break
			}
			candidate := strings.TrimPrefix(line, "Тип: ")
			if !errorTypePattern.MatchString(candidate) {
				return event, false
			}
			event.Type = candidate
		} else if errorFramePattern.MatchString(line) && len(event.Frames) < 12 {
			event.Frames = append(event.Frames, line)
		}
	}
	return event, event.Type != ""
}

func validCollectedException(source string, e exceptionEvent) bool {
	if source != "server" && source != "web" && source != "android" && source != "worker" {
		return false
	}
	if !errorTypePattern.MatchString(e.Type) || !errorComponents[e.Component] || len(e.Frames) > 12 {
		return false
	}
	for _, f := range e.Frames {
		if !errorFramePattern.MatchString(f) {
			return false
		}
	}
	return true
}

// A producer key identifies one product. Neither a browser nor an APK gets it.
// The operator file contains SHA-256 digests, not the delivery keys themselves.
func collectorProduct(header string) (string, error) {
	if !strings.HasPrefix(header, "Bearer ") {
		return "", errors.New("invalid producer")
	}
	product, key, ok := strings.Cut(strings.TrimPrefix(header, "Bearer "), ".")
	if !ok || (product != "socialnet" && product != "messenger" && product != "cloudbox") || len(key) != 64 {
		return "", errors.New("invalid producer")
	}
	if _, err := hex.DecodeString(key); err != nil {
		return "", err
	}
	file, err := os.Open(os.Getenv("MANGO_ERROR_TRACKER_KEYS_FILE")) // #nosec G703 -- operator-owned configuration, not a client-controlled path
	if err != nil {
		return "", err
	}
	defer func() { _ = file.Close() }()
	b, err := io.ReadAll(io.LimitReader(file, 4097))
	if err != nil || len(b) > 4096 {
		return "", errors.New("invalid key file")
	}
	var keys map[string]string
	if json.Unmarshal(b, &keys) != nil {
		return "", errors.New("invalid key file")
	}
	expected := keys[product]
	hash := sha256.Sum256([]byte(key))
	digest := hex.EncodeToString(hash[:])
	if len(expected) != 64 || subtle.ConstantTimeCompare([]byte(expected), []byte(digest)) != 1 {
		return "", errors.New("invalid producer")
	}
	return product, nil
}

func (s *Server) errorCollect(w http.ResponseWriter, r *http.Request) {
	product, err := collectorProduct(r.Header.Get("Authorization"))
	if err != nil {
		writeError(w, 401, "unauthorized", "Неверный ключ отправителя")
		return
	}
	var body struct {
		Source string         `json:"source"`
		Event  exceptionEvent `json:"event"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 8192)
	if !decodeJSON(w, r, &body) {
		return
	}
	if !validCollectedException(body.Source, body.Event) {
		writeError(w, 422, "validation", "Некорректные метаданные ошибки")
		return
	}
	if err = s.recordProductException(r.Context(), product, body.Source, body.Event); err != nil {
		writeError(w, 503, "unavailable", "Сбор ошибок временно недоступен")
		return
	}
	w.WriteHeader(204)
}

func (s *Server) recordProductException(ctx context.Context, product, source string, event exceptionEvent) error {
	if len(event.Frames) > 12 {
		event.Frames = event.Frames[:12]
	}
	parts := []any{source, event.Type, event.Component, event.Frames}
	if product != "socialnet" {
		parts = append([]any{product}, parts...)
	} // retain historical SocialNet fingerprints
	payload, _ := json.Marshal(parts)
	hash := sha256.Sum256(payload)
	frames, _ := json.Marshal(event.Frames)
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 250*time.Millisecond)
	defer cancel()
	_, err := s.store.Pool().Exec(ctx, `INSERT INTO error_groups(fingerprint,product,source,exception_type,component,frames)
 SELECT $1,$2,$3,$4,$5,$6 WHERE EXISTS(SELECT 1 FROM error_groups WHERE fingerprint=$1) OR (SELECT count(*) FROM error_groups)<10000
 ON CONFLICT(fingerprint) DO UPDATE SET occurrences=error_groups.occurrences+1,last_seen=now(),resolved_at=NULL`, hex.EncodeToString(hash[:]), product, source, event.Type, event.Component, frames)
	return err
}
