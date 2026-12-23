package httpapi

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/conference"
)

func (s *Server) handleCallRooms(w http.ResponseWriter, r *http.Request) {
	v := viewerFrom(r.Context())
	ctx := r.Context()
	pool := s.store.Pool()
	w.Header().Set("Cache-Control", "no-store")
	if v.API || v.SID == "" {
		writeError(w, 403, "forbidden", "Войдите в SocialNet для участия в звонке")
		return
	}
	id := chi.URLParam(r, "rid")
	if id == "" {
		if r.Method == "GET" {
			conv, err := strconv.ParseInt(r.URL.Query().Get("conversation_id"), 10, 64)
			if err != nil {
				writeError(w, 400, "invalid", "Выберите беседу")
				return
			}
			if _, err = s.store.ConvAccess(ctx, conv, v.ID); err != nil {
				writeError(w, 404, "not_found", "Беседа недоступна")
				return
			}
			rows, err := pool.Query(ctx, `SELECT id::text,state->>'title' FROM call_rooms WHERE conversation_id=$1 AND expires_at>now() AND NOT (state->>'ended')::boolean ORDER BY created_at DESC LIMIT 20`, conv)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			defer rows.Close()
			items := []map[string]string{}
			for rows.Next() {
				var rid, title string
				if err = rows.Scan(&rid, &title); err != nil {
					s.internalError(w, r, err)
					return
				}
				items = append(items, map[string]string{"id": rid, "title": title})
			}
			if rows.Err() != nil {
				s.internalError(w, r, rows.Err())
				return
			}
			writeJSON(w, 200, map[string]any{"items": items})
			return
		}
		var req struct {
			Conversation int64  `json:"conversation_id"`
			Lobby        bool   `json:"lobby"`
			Title        string `json:"title"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		req.Title = strings.TrimSpace(req.Title)
		if req.Title == "" || utf8.RuneCountInString(req.Title) > 120 {
			writeError(w, 422, "invalid", "Название: от 1 до 120 символов")
			return
		}
		if !s.msgLimiter.allow("room:" + strconv.FormatInt(v.ID, 10)) {
			writeError(w, 429, "rate_limited", "Попробуйте позже")
			return
		}
		conv, err := s.store.ConvAccess(ctx, req.Conversation, v.ID)
		if err != nil {
			writeError(w, 404, "not_found", "Беседа недоступна")
			return
		}
		if conv.Kind == "direct" {
			u, e := s.store.UserByID(ctx, conv.Peer(v.ID))
			if e != nil {
				writeError(w, 404, "not_found", "Собеседник недоступен")
				return
			}
			rel, e := s.store.Relationship(ctx, v.ID, u.ID)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			ok, e := s.mayMessage(ctx, v.ID, u.ID, u.MessagePrivacy, rel)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			if !ok || u.BannedAt != nil {
				writeError(w, 403, "privacy", "Звонки ограничены настройками собеседника")
				return
			}
		}
		state := conference.New(req.Title, v.ID)
		state.Lobby = req.Lobby
		if _, err = pool.Exec(ctx, `DELETE FROM call_rooms WHERE expires_at < now()`); err != nil {
			s.internalError(w, r, err)
			return
		}
		raw, _ := json.Marshal(state)
		b := make([]byte, 16)
		if _, err = rand.Read(b); err != nil {
			s.internalError(w, r, err)
			return
		}
		b[6] = (b[6] & 15) | 64
		b[8] = (b[8] & 63) | 128
		id = fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
		_, err = pool.Exec(ctx, `INSERT INTO call_rooms(id,conversation_id,owner_id,state) VALUES($1,$2,$3,$4)`, id, conv.ID, v.ID, raw)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		// No chat message is sent. Members can discover active rooms from their conversation.
		writeJSON(w, 201, map[string]any{"id": id, "conversation_id": conv.ID})
		return
	}
	if !validUUID(id) {
		writeError(w, 404, "not_found", "Звонок не найден")
		return
	}
	var a conference.Action
	if r.Method == "POST" {
		if !decodeJSON(w, r, &a) {
			return
		}
		if !validUUID(a.Client) {
			writeError(w, 422, "invalid", "Неверный идентификатор подключения")
			return
		}
	} else {
		a.Client = r.URL.Query().Get("client")
	}
	if a.Action == "watch" && a.Video != "" {
		if !validUUID(a.Video) {
			writeError(w, 422, "invalid", "Выберите видео SocialNet")
			return
		}
		video, err := s.store.Video(ctx, a.Video)
		if err != nil {
			writeError(w, 404, "not_found", "Видео недоступно")
			return
		}
		allowed, err := s.videoVisible(ctx, v.ID, video)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if !allowed {
			writeError(w, 404, "not_found", "Видео недоступно")
			return
		}
	}
	if slices.Contains([]string{"chat", "caption", "reaction", "zone_create", "board_add", "request_entry"}, a.Action) && !s.msgLimiter.allow("conference:"+strconv.FormatInt(v.ID, 10)) {
		writeError(w, 429, "rate_limited", "Слишком много действий, попробуйте позже")
		return
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var raw []byte
	var convID int64
	err = tx.QueryRow(ctx, `SELECT conversation_id,state FROM call_rooms WHERE id=$1 AND expires_at>now() FOR UPDATE`, id).Scan(&convID, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Звонок завершён или ссылка истекла")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var members []int64
	var blocked bool
	err = tx.QueryRow(ctx, `SELECT ARRAY(SELECT cs.user_id FROM conversation_state cs JOIN users u ON u.id=cs.user_id WHERE cs.conversation_id=$1 AND u.banned_at IS NULL), EXISTS(SELECT 1 FROM conversations c JOIN blocks b ON (b.blocker_id=c.user_a AND b.blocked_id=c.user_b) OR (b.blocker_id=c.user_b AND b.blocked_id=c.user_a) WHERE c.id=$1 AND c.kind='direct')`, convID).Scan(&members, &blocked)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if blocked || !slices.Contains(members, v.ID) {
		writeError(w, 404, "not_found", "Звонок недоступен")
		return
	}
	limits, err := readCommunicationLimits(ctx, tx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var room conference.Room
	if err = json.Unmarshal(raw, &room); err != nil {
		s.internalError(w, r, err)
		return
	}
	if existing := room.Person(a.Client); existing != nil && (existing.ID != v.ID || existing.Session != v.SID) {
		writeError(w, 403, "forbidden", "Подключение принадлежит другому сеансу")
		return
	}
	now := time.Now().UnixMilli()
	room.Prune(now, members)
	// A removed host cannot leave an ownerless room with recording or broadcast running.
	if !slices.Contains(members, room.Owner) {
		room.Ended = true
		room.Queue = nil
		room.People = nil
		room.Signals = nil
		room.Recording = ""
		room.Broadcast = ""
	}
	if r.Method == "POST" {
		var name string
		err = tx.QueryRow(ctx, `SELECT trim(first_name||' '||last_name) FROM users WHERE id=$1`, v.ID).Scan(&name)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if err = room.ApplyWithLimits(v.ID, v.SID, name, a, now, limits.CallSpeakers, limits.CallViewers); err != nil {
			code := 422
			if errors.Is(err, conference.ErrForbidden) {
				code = 403
			}
			if errors.Is(err, conference.ErrConflict) {
				code = 409
			}
			writeError(w, code, "call_action", err.Error())
			return
		}
	} else if p := room.Person(a.Client); p != nil && p.ID == v.ID && p.Session == v.SID {
		p.Seen = now
	} else {
		room.TouchTicket(v.ID, v.SID, a.Client, now)
	}
	room.Revision++
	raw, err = json.Marshal(room)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if _, err = tx.Exec(ctx, `UPDATE call_rooms SET state=$2,updated_at=now() WHERE id=$1`, id, raw); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"id": id, "conversation_id": convID, "room": room.View(v.ID, v.SID, a.Client), "server_time": now, "max_speakers": limits.CallSpeakers, "max_viewers": limits.CallViewers})
}
