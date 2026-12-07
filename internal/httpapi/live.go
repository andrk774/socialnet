package httpapi

import (
	"context"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type liveStream struct {
	Transport   string    `json:"transport"`
	ExternalURL string    `json:"external_url"`
	ID          int64     `json:"id"`
	OwnerID     int64     `json:"owner_id"`
	Title       string    `json:"title"`
	StartsAt    time.Time `json:"starts_at"`
	Status      string    `json:"status"`
	RecordingID *string   `json:"recording_id"`
	Peak        int       `json:"peak_viewers"`
}
type liveSignal struct {
	UserID     int64  `json:"user_id"`
	Generation int64  `json:"generation"`
	Offer      string `json:"offer"`
	Answer     string `json:"answer"`
}

func (s *Server) liveAllowed(ctx context.Context, me, owner int64) (bool, error) {
	u, err := s.store.UserByID(ctx, owner)
	if err != nil {
		return false, err
	}
	rel, err := s.store.Relationship(ctx, me, owner)
	if err != nil {
		return false, err
	}
	return u.BannedAt == nil && canSee(u.ProfileVisibility, me == owner, rel), nil
}
func (s *Server) handleLive(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	pool := s.store.Pool()
	me := userIDFrom(ctx)
	if chi.URLParam(r, "lid") == "" {
		if r.Method == "POST" {
			var v liveStream
			if !decodeJSON(w, r, &v) {
				return
			}
			v.ExternalURL = strings.TrimSpace(v.ExternalURL)
			if v.ExternalURL != "" {
				u, e := url.Parse(v.ExternalURL)
				if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || len(v.ExternalURL) > 2048 {
					writeError(w, 422, "invalid_external_url", "HTTPS broadcast URL required")
					return
				}
			}
			v.Title = strings.TrimSpace(v.Title)
			if v.Title == "" || len([]rune(v.Title)) > 120 {
				writeError(w, 422, "invalid_title", "invalid title")
				return
			}
			if v.StartsAt.IsZero() {
				v.StartsAt = time.Now()
			}
			v.Transport = "peer"
			if liveMediaEnabled() && v.ExternalURL == "" {
				v.Transport = "server"
			}
			err := pool.QueryRow(ctx, `INSERT INTO live_streams(owner_id,title,starts_at,external_url,transport) VALUES($1,$2,$3,$4,$5) RETURNING id`, me, v.Title, v.StartsAt, v.ExternalURL, v.Transport).Scan(&v.ID)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			v.OwnerID, v.Status = me, "scheduled"
			writeJSON(w, 201, v)
			return
		}
		rows, err := pool.Query(ctx, `SELECT id,owner_id,title,starts_at,status,CASE WHEN video_visible_to($1,recording_id) THEN recording_id::text END,peak_viewers,external_url,transport FROM live_streams ORDER BY id DESC LIMIT 100`, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		raw := []liveStream{}
		for rows.Next() {
			var v liveStream
			if err = rows.Scan(&v.ID, &v.OwnerID, &v.Title, &v.StartsAt, &v.Status, &v.RecordingID, &v.Peak, &v.ExternalURL, &v.Transport); err != nil {
				break
			}
			raw = append(raw, v)
		}
		rows.Close()
		if err == nil {
			err = rows.Err()
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		out := []liveStream{}
		for _, v := range raw {
			ok, e := s.liveAllowed(ctx, me, v.OwnerID)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			if ok {
				out = append(out, v)
			}
		}
		writeJSON(w, 200, map[string]any{"items": out})
		return
	}
	id, ok := pathID(w, r, "lid")
	if !ok {
		return
	}
	var v liveStream
	err := pool.QueryRow(ctx, `SELECT id,owner_id,title,starts_at,status,CASE WHEN video_visible_to($2,recording_id) THEN recording_id::text END,peak_viewers,external_url,transport FROM live_streams WHERE id=$1`, id, me).Scan(&v.ID, &v.OwnerID, &v.Title, &v.StartsAt, &v.Status, &v.RecordingID, &v.Peak, &v.ExternalURL, &v.Transport)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	allowed, err := s.liveAllowed(ctx, me, v.OwnerID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !allowed {
		writeError(w, 404, "not_found", "stream not found")
		return
	}
	// Post cards need metadata only, never room chat or WebRTC signalling.
	if r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/preview") {
		w.Header().Set("Cache-Control", "private, no-store")
		var reminded bool
		if err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM live_reminders WHERE stream_id=$1 AND user_id=$2)`, id, me).Scan(&reminded); err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"stream": v, "reminded": reminded, "server_time": time.Now().UTC()})
		return
	}
	limits, err := readCommunicationLimits(ctx, pool)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	owner := me == v.OwnerID
	var moderator bool
	err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM live_moderators WHERE stream_id=$1 AND user_id=$2)`, id, me).Scan(&moderator)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	moderator = moderator || owner
	if r.Method == "GET" {
		rows, e := pool.Query(ctx, `SELECT user_id,generation,offer,answer FROM live_viewers WHERE stream_id=$1 AND ($2 OR user_id=$3) AND last_seen>now()-interval '45 seconds'`, id, owner, me)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		signals := []liveSignal{}
		for rows.Next() {
			var x liveSignal
			if e = rows.Scan(&x.UserID, &x.Generation, &x.Offer, &x.Answer); e != nil {
				break
			}
			signals = append(signals, x)
		}
		rows.Close()
		if e == nil {
			e = rows.Err()
		}
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		type chat struct {
			ID        int64  `json:"id"`
			AuthorID  int64  `json:"author_id"`
			Name      string `json:"name"`
			Body      string `json:"body"`
			Pinned    bool   `json:"pinned"`
			Reactions int    `json:"reactions"`
		}
		rows, e = pool.Query(ctx, `SELECT c.id,c.author_id,u.username,c.body,c.pinned,(SELECT count(*) FROM live_reactions WHERE message_id=c.id) FROM live_chat c JOIN users u ON u.id=c.author_id WHERE stream_id=$1 ORDER BY pinned DESC,c.id DESC LIMIT 100`, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		chatItems := []chat{}
		for rows.Next() {
			var c chat
			if e = rows.Scan(&c.ID, &c.AuthorID, &c.Name, &c.Body, &c.Pinned, &c.Reactions); e != nil {
				break
			}
			chatItems = append(chatItems, c)
		}
		rows.Close()
		if e == nil {
			e = rows.Err()
		}
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		var count int
		var watched float64
		e = pool.QueryRow(ctx, `SELECT count(*) FILTER(WHERE last_seen>now()-interval '45 seconds'),COALESCE(sum(watch_seconds),0) FROM live_viewers WHERE stream_id=$1`, id).Scan(&count, &watched)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		writeJSON(w, 200, map[string]any{"stream": v, "signals": signals, "chat": chatItems, "can_moderate": moderator, "viewers": count, "watch_seconds": watched, "max_viewers": limits.liveLimit(v)})
		return
	}
	var req struct {
		Action     string `json:"action"`
		UserID     int64  `json:"user_id"`
		Generation int64  `json:"generation"`
		SDP        string `json:"sdp"`
		Body       string `json:"body"`
		MessageID  int64  `json:"message_id"`
		VideoID    string `json:"video_id"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if len(req.SDP) > 100000 {
		writeError(w, 422, "invalid_signal", "signal too large")
		return
	}
	switch req.Action {
	case "start", "end", "offer", "moderator", "unmoderator", "recording":
		if !owner {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
	case "delete", "pin":
		if !moderator {
			writeError(w, 403, "forbidden", "moderator required")
			return
		}
	}
	if (v.ExternalURL != "" || v.Transport == "server") && (req.Action == "offer" || req.Action == "answer") {
		writeError(w, 422, "external_stream", "external broadcasts do not use WebRTC signalling")
		return
	}
	if (req.Action == "offer" || req.Action == "answer") && (!validCallSDP(req.SDP) || req.Generation < 1) {
		writeError(w, 422, "invalid_signal", "valid SDP and generation required")
		return
	}
	// All lifecycle mutations share the stream lock. Authorization reads above
	// do not prevent an end request racing with a join or stale signalling.
	tx, err := pool.Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	err = tx.QueryRow(ctx, `SELECT status FROM live_streams WHERE id=$1 FOR UPDATE`, id).Scan(&v.Status)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	switch req.Action {
	case "join", "offer", "answer", "beat", "chat":
		if v.Status != "live" {
			writeError(w, 409, "not_live", "stream is not live")
			return
		}
	}
	switch req.Action {
	case "start":
		// A broadcaster reconnect invalidates old offers atomically. Ended streams cannot restart.
		var changed int
		err = tx.QueryRow(ctx, `WITH started AS (
 UPDATE live_streams SET status='live',heartbeat_at=now() WHERE id=$1 AND status IN ('scheduled','live') RETURNING id
), reset AS (UPDATE live_viewers SET generation=generation+1,offer='',answer='' WHERE stream_id IN (SELECT id FROM started))
 SELECT count(*) FROM started`, id).Scan(&changed)
		if err == nil && changed == 0 {
			writeError(w, 409, "ended", "stream has ended")
			return
		}
	case "end":
		_, err = tx.Exec(ctx, `UPDATE live_streams SET status='ended' WHERE id=$1`, id)
	case "join":
		if owner {
			writeError(w, 409, "owner", "broadcaster cannot join as viewer")
			return
		}
		if v.Status != "live" {
			writeError(w, 409, "not_live", "stream is not live")
			return
		}
		var count int
		if err == nil {
			err = tx.QueryRow(ctx, `SELECT count(*) FROM live_viewers WHERE stream_id=$1 AND user_id<>$2 AND last_seen>now()-interval '45 seconds'`, id, me).Scan(&count)
		}
		var joined bool
		if err == nil {
			err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM live_viewers WHERE stream_id=$1 AND user_id=$2 AND last_seen>now()-interval '45 seconds')`, id, me).Scan(&joined)
		}
		if err == nil {
			limits, err = readCommunicationLimits(ctx, tx)
		}
		if err == nil && !joined && limits.liveLimit(v) > 0 && count >= limits.liveLimit(v) {
			writeError(w, 409, "full", "Достигнут лимит зрителей, установленный администратором")
			return
		}
		if err == nil {
			_, err = tx.Exec(ctx, `INSERT INTO live_viewers(stream_id,user_id) VALUES($1,$2) ON CONFLICT(stream_id,user_id) DO UPDATE SET generation=live_viewers.generation+1,offer='',answer='',last_seen=now()`, id, me)
		}
		if err == nil {
			_, err = tx.Exec(ctx, `UPDATE live_streams SET peak_viewers=GREATEST(peak_viewers,$2) WHERE id=$1`, id, count+1)
		}
	case "offer":
		tag, e := tx.Exec(ctx, `UPDATE live_viewers SET offer=$4 WHERE stream_id=$1 AND user_id=$2 AND generation=$3 AND last_seen>now()-interval '45 seconds'`, id, req.UserID, req.Generation, req.SDP)
		err = e
		if err == nil && tag.RowsAffected() == 0 {
			writeError(w, 409, "stale_signal", "rejoin the broadcast")
			return
		}
	case "answer":
		tag, e := tx.Exec(ctx, `UPDATE live_viewers SET answer=$4 WHERE stream_id=$1 AND user_id=$2 AND generation=$3 AND last_seen>now()-interval '45 seconds' AND offer<>''`, id, me, req.Generation, req.SDP)
		err = e
		if err == nil && tag.RowsAffected() == 0 {
			writeError(w, 409, "stale_signal", "rejoin the broadcast")
			return
		}
	case "beat":
		if v.Status != "live" {
			writeError(w, 409, "not_live", "stream ended")
			return
		}
		if owner {
			_, err = tx.Exec(ctx, `UPDATE live_streams SET heartbeat_at=now() WHERE id=$1`, id)
		} else {
			_, err = tx.Exec(ctx, `UPDATE live_viewers SET watch_seconds=watch_seconds+LEAST(15,GREATEST(0,EXTRACT(EPOCH FROM now()-last_seen))),last_seen=now() WHERE stream_id=$1 AND user_id=$2`, id, me)
		}
	case "leave":
		_, err = tx.Exec(ctx, `UPDATE live_viewers SET last_seen=now()-interval '1 hour' WHERE stream_id=$1 AND user_id=$2`, id, me)
	case "chat":
		req.Body = strings.TrimSpace(req.Body)
		if v.Status != "live" || req.Body == "" || len([]rune(req.Body)) > 1000 {
			writeError(w, 422, "invalid_message", "live stream and message required")
			return
		}
		_, err = tx.Exec(ctx, `INSERT INTO live_chat(stream_id,author_id,body) VALUES($1,$2,$3)`, id, me, req.Body)
	case "unmoderator":
		_, err = tx.Exec(ctx, `DELETE FROM live_moderators WHERE stream_id=$1 AND user_id=$2`, id, req.UserID)
	case "moderator":
		_, err = tx.Exec(ctx, `INSERT INTO live_moderators(stream_id,user_id) SELECT $1,id FROM users WHERE id=$2 ON CONFLICT DO NOTHING`, id, req.UserID)
	case "delete":
		_, err = tx.Exec(ctx, `DELETE FROM live_chat WHERE id=$1 AND stream_id=$2`, req.MessageID, id)
	case "pin":
		_, err = tx.Exec(ctx, `UPDATE live_chat SET pinned=NOT pinned WHERE id=$1 AND stream_id=$2`, req.MessageID, id)
	case "react":
		_, err = tx.Exec(ctx, `INSERT INTO live_reactions(message_id,user_id) SELECT id,$2 FROM live_chat WHERE id=$1 AND stream_id=$3 ON CONFLICT DO NOTHING`, req.MessageID, me, id)
	case "remind":
		_, err = tx.Exec(ctx, `INSERT INTO live_reminders(stream_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, id, me)
	case "recording":
		if !validUUID(req.VideoID) {
			writeError(w, 422, "invalid_video", "invalid video")
			return
		}
		tag, e := tx.Exec(ctx, `UPDATE live_streams SET recording_id=$2 WHERE id=$1 AND EXISTS(SELECT 1 FROM videos WHERE id=$2 AND owner_id=$3)`, id, req.VideoID, me)
		err = e
		if err == nil && tag.RowsAffected() == 0 {
			writeError(w, 404, "not_found", "owned video required")
			return
		}
	default:
		writeError(w, 422, "invalid_action", "unknown action")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if (req.Action == "end" || req.Action == "leave") && v.Transport == "server" {
		var location string
		e := tx.QueryRow(ctx, `SELECT location FROM live_media_sessions WHERE stream_id=$1 AND user_id=$2`, id, me).Scan(&location)
		if e == nil && removeMediaSession(ctx, location) == nil {
			_, err = tx.Exec(ctx, `DELETE FROM live_media_sessions WHERE stream_id=$1 AND user_id=$2`, id, me)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
		}
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (s *Server) liveMaintenance(ctx context.Context) error {
	_, err := s.store.Pool().Exec(ctx, `UPDATE live_streams SET status='ended' WHERE status='live' AND external_url='' AND heartbeat_at<now()-interval '90 seconds'`)
	if err != nil {
		return err
	}
	_, err = s.store.Pool().Exec(ctx, `WITH due AS (UPDATE live_reminders r SET notified=true FROM live_streams s WHERE r.stream_id=s.id AND NOT r.notified AND s.starts_at<=now()+interval '5 minutes' AND s.status<>'ended' RETURNING r.user_id,s.owner_id)
 INSERT INTO notifications(user_id,type,actor_id) SELECT user_id,'live_reminder',owner_id FROM due`)
	if err != nil {
		return err
	}
	return s.cleanupLiveMedia(ctx)
}
