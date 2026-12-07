package httpapi

import (
	"context"
	"errors"
	"github.com/go-chi/chi/v5"
	"net/http"
	"socialnet/internal/store"
	"strings"
	"time"
)

type chatTopic struct {
	ID     int64  `json:"id"`
	Title  string `json:"title"`
	Closed bool   `json:"closed"`
}
type scheduledMessage struct {
	ID             int64     `json:"id"`
	ConversationID int64     `json:"conversation_id"`
	SenderID       int64     `json:"sender_id"`
	TopicID        *int64    `json:"topic_id"`
	Body           string    `json:"body"`
	SendAt         time.Time `json:"send_at"`
	Status         string    `json:"status"`
	Error          string    `json:"error"`
}

func (s *Server) handleChatTopics(w http.ResponseWriter, r *http.Request) {
	c, ok := s.conversation(w, r)
	if !ok {
		return
	}
	if c.Kind != "group" {
		writeError(w, 422, "group_required", "topics require a group")
		return
	}
	pool := s.store.Pool()
	ctx := r.Context()
	if r.Method == "GET" {
		if chi.URLParam(r, "topic") != "" {
			tid, ok := pathID(w, r, "topic")
			if !ok {
				return
			}
			rows, err := pool.Query(ctx, `SELECT id FROM messages WHERE conversation_id=$1 AND topic_id=$2 AND deleted_at IS NULL ORDER BY id DESC LIMIT 100`, c.ID, tid)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			ids := []int64{}
			for rows.Next() {
				var id int64
				if err = rows.Scan(&id); err != nil {
					break
				}
				ids = append(ids, id)
			}
			rows.Close()
			if err == nil {
				err = rows.Err()
			}
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			out := []store.Message{}
			for _, id := range ids {
				m, e := s.store.MessageByID(ctx, id)
				if e != nil {
					s.internalError(w, r, e)
					return
				}
				out = append(out, *m)
			}
			writeJSON(w, 200, map[string]any{"items": out})
			return
		}
		rows, err := pool.Query(ctx, `SELECT id,title,closed FROM chat_topics WHERE conversation_id=$1 ORDER BY id DESC LIMIT 100`, c.ID)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		out := []chatTopic{}
		for rows.Next() {
			var t chatTopic
			if err = rows.Scan(&t.ID, &t.Title, &t.Closed); err != nil {
				s.internalError(w, r, err)
				return
			}
			out = append(out, t)
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": out})
		return
	}
	var t chatTopic
	if !decodeJSON(w, r, &t) {
		return
	}
	t.Title = strings.TrimSpace(t.Title)
	if t.Title == "" || len([]rune(t.Title)) > 100 {
		writeError(w, 422, "invalid_title", "invalid title")
		return
	}
	var err error
	if r.Method == "PATCH" {
		if c.MyRole != "owner" && c.MyRole != "admin" {
			writeError(w, 403, "forbidden", "chat administrator required")
			return
		}
		tid, ok := pathID(w, r, "topic")
		if !ok {
			return
		}
		_, err = pool.Exec(ctx, `UPDATE chat_topics SET title=$3,closed=$4 WHERE id=$1 AND conversation_id=$2`, tid, c.ID, t.Title, t.Closed)
		t.ID = tid
	} else {
		err = pool.QueryRow(ctx, `INSERT INTO chat_topics(conversation_id,title,creator_id) VALUES($1,$2,$3) RETURNING id`, c.ID, t.Title, userIDFrom(ctx)).Scan(&t.ID)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, t)
}

func (s *Server) handleScheduledMessages(w http.ResponseWriter, r *http.Request) {
	c, ok := s.conversation(w, r)
	if !ok {
		return
	}
	me := userIDFrom(r.Context())
	pool := s.store.Pool()
	ctx := r.Context()
	if r.Method == "GET" {
		rows, err := pool.Query(ctx, `SELECT id,body,send_at,status,error,topic_id FROM scheduled_messages WHERE conversation_id=$1 AND sender_id=$2 ORDER BY id DESC LIMIT 100`, c.ID, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		out := []scheduledMessage{}
		for rows.Next() {
			m := scheduledMessage{ConversationID: c.ID, SenderID: me}
			if err = rows.Scan(&m.ID, &m.Body, &m.SendAt, &m.Status, &m.Error, &m.TopicID); err != nil {
				s.internalError(w, r, err)
				return
			}
			out = append(out, m)
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": out})
		return
	}
	if r.Method == "DELETE" {
		id, ok := pathID(w, r, "scheduled")
		if !ok {
			return
		}
		tag, err := pool.Exec(ctx, `UPDATE scheduled_messages SET status='cancelled' WHERE id=$1 AND sender_id=$2 AND conversation_id=$3 AND status='pending'`, id, me, c.ID)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if tag.RowsAffected() == 0 {
			writeError(w, 409, "not_pending", "message already processed")
			return
		}
		w.WriteHeader(204)
		return
	}
	var m scheduledMessage
	if !decodeJSON(w, r, &m) {
		return
	}
	m.Body = strings.TrimSpace(m.Body)
	if len([]rune(m.Body)) < 1 || len([]rune(m.Body)) > 4000 || m.SendAt.Before(time.Now().Add(30*time.Second)) || m.SendAt.After(time.Now().Add(365*24*time.Hour)) {
		writeError(w, 422, "invalid_schedule", "text and future time required")
		return
	}
	if m.TopicID != nil {
		var valid bool
		err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM chat_topics WHERE id=$1 AND conversation_id=$2 AND NOT closed)`, *m.TopicID, c.ID).Scan(&valid)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if !valid {
			writeError(w, 404, "not_found", "topic not found")
			return
		}
	}
	err := pool.QueryRow(ctx, `INSERT INTO scheduled_messages(conversation_id,sender_id,body,send_at,topic_id) VALUES($1,$2,$3,$4,$5) RETURNING id`, c.ID, me, m.Body, m.SendAt, m.TopicID).Scan(&m.ID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	m.Status = "pending"
	writeJSON(w, 201, m)
}

// PublishDueMessages preserves the membership and direct-message privacy rules at delivery.
// SendMessage locks the schedule and commits message plus status in one transaction.
func (s *Server) PublishDueMessages(ctx context.Context) error {
	pool := s.store.Pool()
	rows, err := pool.Query(ctx, `SELECT id,conversation_id,sender_id,topic_id,body FROM scheduled_messages WHERE status='pending' AND send_at<=now() ORDER BY send_at LIMIT 50`)
	if err != nil {
		return err
	}
	due := []scheduledMessage{}
	for rows.Next() {
		var m scheduledMessage
		if err = rows.Scan(&m.ID, &m.ConversationID, &m.SenderID, &m.TopicID, &m.Body); err != nil {
			break
		}
		due = append(due, m)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		return err
	}
	for _, m := range due {
		c, e := s.store.ConvAccess(ctx, m.ConversationID, m.SenderID)
		if e != nil && !errors.Is(e, store.ErrNotFound) {
			return e
		}
		allowed := e == nil
		if allowed {
			u, e := s.store.UserByID(ctx, m.SenderID)
			if e != nil {
				return e
			}
			allowed = u.BannedAt == nil
		}
		if allowed && c.Kind == "direct" {
			peer, e := s.store.UserByID(ctx, c.Peer(m.SenderID))
			if e != nil {
				return e
			}
			rel, e := s.store.Relationship(ctx, m.SenderID, peer.ID)
			if e != nil {
				return e
			}
			allowed, e = s.mayMessage(ctx, m.SenderID, peer.ID, peer.MessagePrivacy, rel)
			if e != nil {
				return e
			}
			allowed = allowed && peer.BannedAt == nil
		}
		if !allowed {
			if _, e = pool.Exec(ctx, `UPDATE scheduled_messages SET status='failed',error='Delivery permission changed' WHERE id=$1 AND status='pending'`, m.ID); e != nil {
				return e
			}
			continue
		}
		msg, e := s.store.SendMessage(ctx, store.NewMessage{ConversationID: m.ConversationID, SenderID: m.SenderID, TopicID: m.TopicID, Body: m.Body, ScheduledID: &m.ID})
		if errors.Is(e, store.ErrNotPending) {
			continue
		}
		if errors.Is(e, store.ErrNotFound) {
			if _, e = pool.Exec(ctx, `UPDATE scheduled_messages SET status='failed',error='Conversation or topic unavailable' WHERE id=$1 AND status='pending'`, m.ID); e != nil {
				return e
			}
			continue
		}
		if e != nil {
			return e
		}
		s.broadcast(ctx, c, m.SenderID, msg)
	}
	return nil
}
