package httpapi

import (
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type supportTicket struct {
	ID        int64     `json:"id"`
	OwnerID   int64     `json:"owner_id"`
	Subject   string    `json:"subject"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
type supportReply struct {
	ID        int64     `json:"id"`
	AuthorID  int64     `json:"author_id"`
	Staff     bool      `json:"staff"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
}

// Staff endpoints are registered only inside the audited admin route.
func (s *Server) tickets(staff bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		uid := userIDFrom(ctx)
		pool := s.store.Pool()
		raw := chi.URLParam(r, "ticket")
		id, _ := strconv.ParseInt(raw, 10, 64)
		if raw != "" && id <= 0 {
			writeError(w, 404, "not_found", "ticket not found")
			return
		}
		if raw == "" && r.Method == "GET" {
			before, _ := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
			status := r.URL.Query().Get("status")
			if status != "" && status != "open" && status != "closed" {
				writeError(w, 400, "bad_request", "invalid status")
				return
			}
			query := strings.TrimSpace(r.URL.Query().Get("q"))
			if utf8.RuneCountInString(query) > 200 {
				writeError(w, 400, "bad_request", "query too long")
				return
			}
			rows, err := pool.Query(ctx, `SELECT id,owner_id,subject,status,created_at,updated_at FROM support_tickets t WHERE ($1 OR owner_id=$2) AND ($3::bigint=0 OR id<$3) AND ($4='' OR status=$4) AND ($5='' OR strpos(lower(subject),lower($5))>0 OR id::text=$5 OR EXISTS (SELECT 1 FROM support_replies r WHERE r.ticket_id=t.id AND strpos(lower(r.body),lower($5))>0)) ORDER BY id DESC LIMIT 51`, staff, uid, before, status, query)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			defer rows.Close()
			items := []supportTicket{}
			for rows.Next() {
				var t supportTicket
				if err = rows.Scan(&t.ID, &t.OwnerID, &t.Subject, &t.Status, &t.CreatedAt, &t.UpdatedAt); err != nil {
					s.internalError(w, r, err)
					return
				}
				items = append(items, t)
			}
			if err = rows.Err(); err != nil {
				s.internalError(w, r, err)
				return
			}
			var next int64
			if len(items) > 50 {
				items = items[:50]
				next = items[49].ID
			}
			writeJSON(w, 200, map[string]any{"items": items, "next_cursor": next})
			return
		}
		if raw == "" && r.Method == "POST" {
			var req struct {
				Subject string `json:"subject"`
				Message string `json:"message"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			req.Subject = strings.TrimSpace(req.Subject)
			req.Message = strings.TrimSpace(req.Message)
			if req.Subject == "" || utf8.RuneCountInString(req.Subject) > 200 || req.Message == "" || utf8.RuneCountInString(req.Message) > 5000 {
				writeError(w, 422, "validation", "subject: 1-200; message: 1-5000 characters")
				return
			}
			tx, err := pool.Begin(ctx)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			defer func() { _ = tx.Rollback(ctx) }()
			err = tx.QueryRow(ctx, `INSERT INTO support_tickets(owner_id,subject) VALUES($1,$2) RETURNING id`, uid, req.Subject).Scan(&id)
			if err == nil {
				_, err = tx.Exec(ctx, `INSERT INTO support_replies(ticket_id,author_id,body) VALUES($1,$2,$3)`, id, uid, req.Message)
			}
			if err == nil {
				err = tx.Commit(ctx)
			}
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			writeJSON(w, 201, map[string]any{"id": id})
			return
		}
		tx, err := pool.Begin(ctx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		var t supportTicket
		err = tx.QueryRow(ctx, `SELECT id,owner_id,subject,status,created_at,updated_at FROM support_tickets WHERE id=$1 AND ($2 OR owner_id=$3) FOR UPDATE`, id, staff, uid).Scan(&t.ID, &t.OwnerID, &t.Subject, &t.Status, &t.CreatedAt, &t.UpdatedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "ticket not found")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if r.Method == "GET" {
			after, _ := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
			rows, e := tx.Query(ctx, `SELECT id,author_id,staff,body,created_at FROM support_replies WHERE ticket_id=$1 AND id>$2 ORDER BY id LIMIT 101`, id, after)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			items := []supportReply{}
			for rows.Next() {
				var m supportReply
				if e = rows.Scan(&m.ID, &m.AuthorID, &m.Staff, &m.Body, &m.CreatedAt); e != nil {
					break
				}
				items = append(items, m)
			}
			rows.Close()
			if e == nil {
				e = rows.Err()
			}
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			var next int64
			if len(items) > 100 {
				items = items[:100]
				next = items[99].ID
			}
			writeJSON(w, 200, map[string]any{"ticket": t, "items": items, "next_cursor": next})
			return
		}
		if r.Method == "PATCH" {
			var req struct {
				Status string `json:"status"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			if req.Status != "open" && req.Status != "closed" {
				writeError(w, 422, "validation", "invalid status")
				return
			}
			_, err = tx.Exec(ctx, `UPDATE support_tickets SET status=$2,updated_at=now() WHERE id=$1`, id, req.Status)
		} else {
			var req struct {
				Message string `json:"message"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			req.Message = strings.TrimSpace(req.Message)
			if req.Message == "" || utf8.RuneCountInString(req.Message) > 5000 {
				writeError(w, 422, "validation", "message: 1-5000 characters")
				return
			}
			if t.Status == "closed" {
				writeError(w, 409, "closed", "reopen ticket before replying")
				return
			}
			_, err = tx.Exec(ctx, `INSERT INTO support_replies(ticket_id,author_id,staff,body) VALUES($1,$2,$3,$4)`, id, uid, staff, req.Message)
			if err == nil {
				_, err = tx.Exec(ctx, `UPDATE support_tickets SET updated_at=now() WHERE id=$1`, id)
			}
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
	}
}
