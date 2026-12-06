package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// The media service is an operator-controlled private origin, never a URL
// supplied by a viewer. Credentials and upstream session URLs stay on the API.
func liveMediaOrigin() string { return strings.TrimRight(os.Getenv("LIVE_MEDIA_URL"), "/") }
func liveMediaEnabled() bool {
	return validLiveOrigin(liveMediaOrigin()) && os.Getenv("LIVE_MEDIA_PASSWORD") != ""
}
func validLiveOrigin(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil && u.Path == "" && u.RawQuery == "" && u.Fragment == ""
}
func liveSessionPath(location string, id int64) (string, error) {
	base, e := url.Parse(liveMediaOrigin())
	if e != nil {
		return "", e
	}
	u, e := url.Parse(location)
	if e != nil {
		return "", e
	}
	u = base.ResolveReference(u)
	prefix := fmt.Sprintf("/live-%d/", id)
	if u.Scheme != base.Scheme || u.Host != base.Host || u.User != nil || u.RawQuery != "" || u.Fragment != "" || !strings.HasPrefix(u.Path, prefix) || strings.Contains(u.Path, "..") {
		return "", errors.New("invalid media session location")
	}
	parts := strings.Split(strings.TrimPrefix(u.Path, prefix), "/")
	if len(parts) != 2 || (parts[0] != "whip" && parts[0] != "whep") || !validUUID(parts[1]) {
		return "", errors.New("invalid media session path")
	}
	return u.Path, nil
}
func mediaRequest(ctx context.Context, method, origin, path, body string) (*http.Response, error) {
	relative, err := url.Parse(path)
	if !validLiveOrigin(origin) || err != nil || relative.IsAbs() || relative.Host != "" || !strings.HasPrefix(path, "/") || strings.HasPrefix(path, "//") {
		return nil, errors.New("invalid media endpoint")
	}
	// #nosec G704 -- private helper targets only configured media/recording origins; paths are fixed or validated same-origin sessions.
	req, e := http.NewRequestWithContext(ctx, method, origin+path, strings.NewReader(body))
	if e != nil {
		return nil, e
	}
	req.SetBasicAuth("socialnet", os.Getenv("LIVE_MEDIA_PASSWORD"))
	if body != "" {
		req.Header.Set("Content-Type", "application/sdp")
	}
	client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	return client.Do(req) // #nosec G704 -- operator-configured media/recording origin only, validated path and no redirects.
}
func removeMediaSession(ctx context.Context, path string) error {
	resp, e := mediaRequest(ctx, "DELETE", liveMediaOrigin(), path, "")
	if e != nil {
		return errors.New("media service unavailable")
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != 200 && resp.StatusCode != 204 && resp.StatusCode != 404 {
		return errors.New("media session cleanup failed")
	}
	return nil
}
func (s *Server) handleLiveMedia(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	id, ok := pathID(w, r, "lid")
	if !ok {
		return
	}
	ctx := r.Context()
	me := userIDFrom(ctx)
	if !liveMediaEnabled() {
		writeError(w, 503, "media_unavailable", "Сервер трансляций не настроен")
		return
	}
	tx, e := s.store.Pool().Begin(ctx)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var owner int64
	var state, transport string
	e = tx.QueryRow(ctx, `SELECT owner_id,status,transport FROM live_streams WHERE id=$1 FOR UPDATE`, id).Scan(&owner, &state, &transport)
	if errors.Is(e, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	allowed, e := s.liveAllowed(ctx, me, owner)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if !allowed {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	var old string
	e = tx.QueryRow(ctx, `SELECT location FROM live_media_sessions WHERE stream_id=$1 AND user_id=$2`, id, me).Scan(&old)
	if e != nil && !errors.Is(e, pgx.ErrNoRows) {
		s.internalError(w, r, e)
		return
	}
	if r.Method == "DELETE" {
		if old != "" {
			if e = removeMediaSession(ctx, old); e != nil {
				writeError(w, 503, "media_unavailable", e.Error())
				return
			}
		}
		_, e = tx.Exec(ctx, `DELETE FROM live_media_sessions WHERE stream_id=$1 AND user_id=$2`, id, me)
		if e == nil {
			e = tx.Commit(ctx)
		}
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	if transport != "server" || state != "live" {
		writeError(w, 409, "not_live", "stream is not live on media server")
		return
	}
	if me != owner {
		var joined bool
		e = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM live_viewers WHERE stream_id=$1 AND user_id=$2 AND last_seen>now()-interval '45 seconds')`, id, me).Scan(&joined)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if !joined {
			writeError(w, 409, "join_required", "join first")
			return
		}
	}
	var req struct {
		SDP string `json:"sdp"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validCallSDP(req.SDP) {
		writeError(w, 422, "invalid_signal", "valid SDP required")
		return
	}
	if old != "" {
		if e = removeMediaSession(ctx, old); e != nil {
			writeError(w, 503, "media_unavailable", e.Error())
			return
		}
	}
	protocol := "whep"
	if me == owner {
		protocol = "whip"
	}
	resp, e := mediaRequest(ctx, "POST", liveMediaOrigin(), fmt.Sprintf("/live-%d/%s", id, protocol), req.SDP)
	if e != nil {
		writeError(w, 503, "media_unavailable", "Сервер трансляций недоступен")
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != 201 {
		writeError(w, 503, "media_unavailable", "Поток ещё не готов или сервер отклонил подключение")
		return
	}
	location, e := liveSessionPath(resp.Header.Get("Location"), id)
	if e != nil {
		writeError(w, 502, "invalid_media_response", "invalid session location")
		return
	}
	saved := false
	defer func() {
		if !saved {
			cleanup, cancel := context.WithTimeout(context.Background(), 8*time.Second)
			defer cancel()
			_ = removeMediaSession(cleanup, location)
		}
	}()
	answer, e := io.ReadAll(io.LimitReader(resp.Body, 64001))
	if e != nil || !validCallSDP(string(answer)) {
		writeError(w, 502, "invalid_media_response", "invalid SDP answer")
		return
	}
	_, e = tx.Exec(ctx, `INSERT INTO live_media_sessions(stream_id,user_id,location) VALUES($1,$2,$3) ON CONFLICT(stream_id,user_id) DO UPDATE SET location=excluded.location`, id, me, location)
	if e == nil {
		e = tx.Commit(ctx)
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	saved = true
	writeJSON(w, 200, map[string]string{"sdp": string(answer)})
}

func (s *Server) cleanupLiveMedia(ctx context.Context) error {
	rows, e := s.store.Pool().Query(ctx, `SELECT m.stream_id,m.user_id,m.location FROM live_media_sessions m JOIN live_streams s ON s.id=m.stream_id WHERE s.status='ended' OR (m.user_id<>s.owner_id AND NOT EXISTS(SELECT 1 FROM live_viewers v WHERE v.stream_id=m.stream_id AND v.user_id=m.user_id AND v.last_seen>now()-interval '45 seconds')) LIMIT 100`)
	if e != nil {
		return e
	}
	type session struct {
		id, uid int64
		path    string
	}
	var pending []session
	for rows.Next() {
		var x session
		if e = rows.Scan(&x.id, &x.uid, &x.path); e != nil {
			break
		}
		pending = append(pending, x)
	}
	rows.Close()
	if e != nil {
		return e
	}
	if e = rows.Err(); e != nil {
		return e
	}
	for _, x := range pending {
		e = func() error {
			tx, err := s.store.Pool().Begin(ctx)
			if err != nil {
				return err
			}
			defer func() { _ = tx.Rollback(ctx) }()
			var state string
			if err = tx.QueryRow(ctx, `SELECT status FROM live_streams WHERE id=$1 FOR UPDATE`, x.id).Scan(&state); errors.Is(err, pgx.ErrNoRows) {
				return nil
			} else if err != nil {
				return err
			}
			var stale bool
			err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM live_media_sessions m JOIN live_streams s ON s.id=m.stream_id WHERE m.stream_id=$1 AND m.user_id=$2 AND m.location=$3 AND (s.status='ended' OR (m.user_id<>s.owner_id AND NOT EXISTS(SELECT 1 FROM live_viewers v WHERE v.stream_id=m.stream_id AND v.user_id=m.user_id AND v.last_seen>now()-interval '45 seconds'))))`, x.id, x.uid, x.path).Scan(&stale)
			if err != nil {
				return err
			}
			if !stale {
				return nil
			}
			if err = removeMediaSession(ctx, x.path); err != nil {
				return nil
			} // retry on next maintenance pass
			if _, err = tx.Exec(ctx, `DELETE FROM live_media_sessions WHERE stream_id=$1 AND user_id=$2 AND location=$3`, x.id, x.uid, x.path); err != nil {
				return err
			}
			return tx.Commit(ctx)
		}()
		if e != nil {
			return e
		}
	}
	return nil
}

func (s *Server) handleLiveHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	turn, e := s.loadTURN(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	result := map[string]any{"server_configured": liveMediaEnabled(), "turn_configured": turn.Enabled && turn.SecretSet, "mode": "peer", "media_reachable": false}
	if liveMediaEnabled() {
		result["mode"] = "server"
		// MediaMTX only configures live-* paths. OPTIONS on reserved ID 0 checks
		// the WHEP endpoint without creating a stream or a media session.
		resp, e := mediaRequest(r.Context(), "OPTIONS", liveMediaOrigin(), "/live-0/whep", "")
		if e == nil {
			result["media_reachable"] = resp.StatusCode == 204 || resp.StatusCode == 200
			_ = resp.Body.Close()
		}
	}
	var live, scheduled int
	e = s.store.Pool().QueryRow(r.Context(), `SELECT count(*) FILTER(WHERE status='live'),count(*) FILTER(WHERE status='scheduled') FROM live_streams`).Scan(&live, &scheduled)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	result["live"] = live
	result["scheduled"] = scheduled
	// Explicitly distinguish HTTP reachability from a real ICE/media test.
	result["note"] = "HTTP-проверка не проверяет передачу видео. Выполните тест между двумя сетями."
	writeJSON(w, 200, result)
}

// Recordings are served only through the authenticated API. Upstream URLs and
// global service credentials are never sent to the browser.
func (s *Server) handleLiveRecordings(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "lid")
	if !ok {
		return
	}
	var owner int64
	var transport string
	e := s.store.Pool().QueryRow(r.Context(), `SELECT owner_id,transport FROM live_streams WHERE id=$1`, id).Scan(&owner, &transport)
	if errors.Is(e, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	allowed, e := s.liveAllowed(r.Context(), userIDFrom(r.Context()), owner)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if !allowed {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	origin := strings.TrimRight(os.Getenv("LIVE_PLAYBACK_URL"), "/")
	if transport != "server" || !validLiveOrigin(origin) {
		writeJSON(w, 200, map[string]any{"items": []any{}})
		return
	}
	q := url.Values{"path": {fmt.Sprintf("live-%d", id)}}
	resp, e := mediaRequest(r.Context(), "GET", origin, "/list?"+q.Encode(), "")
	if e != nil {
		writeError(w, 503, "recordings_unavailable", "Записи временно недоступны")
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == 404 {
		writeJSON(w, 200, map[string]any{"items": []any{}})
		return
	}
	if resp.StatusCode != 200 {
		writeError(w, 502, "recordings_unavailable", "Не удалось получить записи")
		return
	}
	var parts []struct {
		Start    time.Time `json:"start"`
		Duration float64   `json:"duration"`
	}
	if e = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&parts); e != nil {
		writeError(w, 502, "recordings_unavailable", "Некорректный ответ сервера записей")
		return
	}
	out := []map[string]any{}
	for _, part := range parts {
		if part.Duration <= 0 {
			continue
		}
		params := url.Values{"start": {part.Start.Format(time.RFC3339Nano)}, "duration": {fmt.Sprint(part.Duration)}}
		out = append(out, map[string]any{"start": part.Start, "duration": part.Duration, "url": fmt.Sprintf("/video/live/%d/recording?%s", id, params.Encode())})
	}
	writeJSON(w, 200, map[string]any{"items": out})
}

func (s *Server) handleLiveRecording(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "lid")
	if !ok {
		return
	}
	var owner int64
	var transport string
	e := s.store.Pool().QueryRow(r.Context(), `SELECT owner_id,transport FROM live_streams WHERE id=$1`, id).Scan(&owner, &transport)
	if errors.Is(e, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	allowed, e := s.liveAllowed(r.Context(), userIDFrom(r.Context()), owner)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if !allowed || transport != "server" {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	start, e := time.Parse(time.RFC3339Nano, r.URL.Query().Get("start"))
	duration, de := strconv.ParseFloat(r.URL.Query().Get("duration"), 64)
	if e != nil || de != nil || !(duration > 0 && duration <= 86400) {
		writeError(w, 422, "invalid_range", "invalid recording range")
		return
	}
	origin := strings.TrimRight(os.Getenv("LIVE_PLAYBACK_URL"), "/")
	if !validLiveOrigin(origin) {
		writeError(w, 503, "unavailable", "recordings not configured")
		return
	}
	q := url.Values{"path": {fmt.Sprintf("live-%d", id)}, "start": {start.Format(time.RFC3339Nano)}, "duration": {fmt.Sprint(duration)}, "format": {"fmp4"}}
	req, e := http.NewRequestWithContext(r.Context(), "GET", origin+"/get?"+q.Encode(), nil) // #nosec G704 -- operator recording origin and fixed /get path; parameters encoded with url.Values, no redirects.
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	req.SetBasicAuth("socialnet", os.Getenv("LIVE_MEDIA_PASSWORD"))
	client := &http.Client{Timeout: 30 * time.Minute, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	resp, e := client.Do(req) // #nosec G704 -- fixed recording service from operator configuration, never a caller-selected origin; no redirects.
	if e != nil {
		writeError(w, 503, "unavailable", "recording unavailable")
		return
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != 200 {
		writeError(w, 404, "not_found", "recording not found")
		return
	}
	w.Header().Set("Content-Type", "video/mp4")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = io.Copy(w, resp.Body)
}
