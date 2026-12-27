package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"socialnet/internal/store"
)

type supportTicket struct {
	ID         int64     `json:"id"`
	OwnerID    int64     `json:"owner_id"`
	Subject    string    `json:"subject"`
	Status     string    `json:"status"`
	Kind       string    `json:"kind"`
	Priority   string    `json:"priority"`
	AssigneeID *int64    `json:"assignee_id"`
	Revision   int64     `json:"revision"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}
type supportReply struct {
	ID        int64     `json:"id"`
	AuthorID  int64     `json:"author_id"`
	Staff     bool      `json:"staff"`
	Internal  bool      `json:"internal"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
}

// Staff endpoints are registered only inside the audited admin route.
func (s *Server) tickets(staff bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		uid := userIDFrom(ctx)
		actor := viewerFrom(ctx)
		if staff && !actor.Can("support.read") {
			writeError(w, 403, "forbidden", "support.read required")
			return
		}
		internal := staff && actor.Can("support.internal")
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
			if status != "" && !validTicketStatus(status) {
				writeError(w, 400, "bad_request", "invalid status")
				return
			}
			query := strings.TrimSpace(r.URL.Query().Get("q"))
			kind, priority := r.URL.Query().Get("kind"), r.URL.Query().Get("priority")
			assignee, parseErr := strconv.ParseInt(r.URL.Query().Get("assignee_id"), 10, 64)
			if (kind != "" && !validTicketKind(kind)) || (priority != "" && !validTicketPriority(priority)) || (r.URL.Query().Has("assignee_id") && (parseErr != nil || assignee < 0)) {
				writeError(w, 400, "bad_request", "invalid queue filter")
				return
			}
			if utf8.RuneCountInString(query) > 200 {
				writeError(w, 400, "bad_request", "query too long")
				return
			}
			rows, err := pool.Query(ctx, `SELECT id,owner_id,subject,status,created_at,updated_at,kind,priority,assignee_id,revision FROM support_tickets t WHERE ($1 OR owner_id=$2) AND ($3::bigint=0 OR id<$3) AND ($4='' OR status=$4) AND ($6='' OR kind=$6) AND ($7='' OR priority=$7) AND (NOT $8 OR coalesce(assignee_id,0)=$9) AND ($5='' OR strpos(lower(subject),lower($5))>0 OR id::text=$5 OR EXISTS (SELECT 1 FROM support_replies r WHERE r.ticket_id=t.id AND (NOT r.internal OR $10) AND strpos(lower(r.body),lower($5))>0)) ORDER BY id DESC LIMIT 51`, staff, uid, before, status, query, kind, priority, r.URL.Query().Has("assignee_id"), assignee, internal)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			defer rows.Close()
			items := []supportTicket{}
			for rows.Next() {
				var t supportTicket
				if err = rows.Scan(&t.ID, &t.OwnerID, &t.Subject, &t.Status, &t.CreatedAt, &t.UpdatedAt, &t.Kind, &t.Priority, &t.AssigneeID, &t.Revision); err != nil {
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
				Subject   string       `json:"subject"`
				RequestID string       `json:"request_id"`
				Context   *formContext `json:"context"`
				Message   string       `json:"message"`
				Kind      string       `json:"kind"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			req.Subject = strings.TrimSpace(req.Subject)
			req.Message = strings.TrimSpace(req.Message)
			if req.RequestID != "" && !formUUID.MatchString(req.RequestID) || !req.Context.valid() {
				writeError(w, 422, "validation", "invalid request ID or support context")
				return
			}
			if c := req.Context; c != nil && req.Message != "" {
				req.Message += "\n\n" + c.Build
				if c.Article != "" {
					req.Message += "\nСтатья " + c.Article
				}
				if c.Link != "" {
					req.Message += "\n" + c.Link
				}
			}

			if req.Kind == "" {
				req.Kind = "support"
			}
			if !validTicketKind(req.Kind) {
				writeError(w, 422, "validation", "invalid kind")
				return
			}
			if req.Subject == "" || utf8.RuneCountInString(req.Subject) > 200 || req.Message == "" || utf8.RuneCountInString(req.Message) > 5000 {
				writeError(w, 422, "validation", "subject: 1-200; message: 1-5000 characters")
				return
			}
			var deliveries []ticketDelivery
			tx, err := pool.Begin(ctx)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			defer func() { _ = tx.Rollback(ctx) }()
			err = tx.QueryRow(ctx, `INSERT INTO support_tickets(owner_id,subject,kind,request_id)
 VALUES($1,$2,$4,NULLIF($3,'')::uuid) ON CONFLICT(owner_id,request_id) DO NOTHING RETURNING id`, uid, req.Subject, req.RequestID, req.Kind).Scan(&id)
			if errors.Is(err, pgx.ErrNoRows) {
				var same bool
				err = tx.QueryRow(ctx, `SELECT t.id,t.subject=$3 AND r.body=$4 AND t.kind=$5
             FROM support_tickets t JOIN support_replies r ON r.ticket_id=t.id
             WHERE t.owner_id=$1 AND t.request_id=$2::uuid ORDER BY r.id LIMIT 1`, uid, req.RequestID, req.Subject, req.Message, req.Kind).Scan(&id, &same)
				if err != nil {
					s.internalError(w, r, err)
					return
				}
				if !same {
					writeError(w, 409, "request_changed", "Обращение уже принято с другим текстом. Проверьте список обращений.")
					return
				}
				writeJSON(w, 200, map[string]any{"id": id})
				return
			}
			if err == nil {
				_, err = tx.Exec(ctx, `INSERT INTO support_replies(ticket_id,author_id,body) VALUES($1,$2,$3)`, id, uid, req.Message)
			}
			if err == nil {
				deliveries, err = ticketNotify(ctx, tx, id, uid, false)
			}
			if err == nil {
				err = tx.Commit(ctx)
			}
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			s.deliverTicketNotifications(ctx, deliveries)
			if strings.HasPrefix(req.Subject, "Автодиагностика Android ") {
				if event, ok := androidDiagnosticEvent(req.Message); ok {
					s.recordException(r, "android", event)
				}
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
		err = tx.QueryRow(ctx, `SELECT id,owner_id,subject,status,created_at,updated_at,kind,priority,assignee_id,revision FROM support_tickets WHERE id=$1 AND ($2 OR owner_id=$3) FOR UPDATE`, id, staff, uid).Scan(&t.ID, &t.OwnerID, &t.Subject, &t.Status, &t.CreatedAt, &t.UpdatedAt, &t.Kind, &t.Priority, &t.AssigneeID, &t.Revision)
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
			rows, e := tx.Query(ctx, `SELECT id,author_id,staff,body,created_at,internal FROM support_replies WHERE ticket_id=$1 AND id>$2 AND (NOT internal OR $3) ORDER BY id LIMIT 101`, id, after, internal)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			items := []supportReply{}
			for rows.Next() {
				var m supportReply
				if e = rows.Scan(&m.ID, &m.AuthorID, &m.Staff, &m.Body, &m.CreatedAt, &m.Internal); e != nil {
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
			writeJSON(w, 200, map[string]any{"ticket": t, "items": items, "next_cursor": next, "permissions": map[string]bool{"reply": !staff || actor.Can("support.reply"), "assign": staff && actor.Can("support.assign"), "internal": internal}})
			return
		}
		var deliveries []ticketDelivery
		isInternal := false
		if r.Method == "PATCH" {
			var req struct {
				Status     string `json:"status"`
				Priority   string `json:"priority"`
				AssigneeID *int64 `json:"assignee_id"`
				Revision   *int64 `json:"revision"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			if req.Revision != nil && *req.Revision != t.Revision {
				writeError(w, 409, "version_conflict", "ticket changed; reload before saving")
				return
			}
			if req.Status == "" && req.Priority == "" && req.AssigneeID == nil {
				writeError(w, 422, "validation", "no changes")
				return
			}
			if req.Status != "" && (!validTicketStatus(req.Status) || (!staff && req.Status != "open" && req.Status != "closed")) {
				writeError(w, 422, "validation", "invalid status")
				return
			}
			if staff && req.Status != "" && !actor.Can("support.reply") {
				writeError(w, 403, "forbidden", "support.reply required")
				return
			}
			if (req.Priority != "" || req.AssigneeID != nil) && (!staff || !actor.Can("support.assign")) {
				writeError(w, 403, "forbidden", "support.assign required")
				return
			}
			if req.Priority != "" && !validTicketPriority(req.Priority) {
				writeError(w, 422, "validation", "invalid priority")
				return
			}
			if req.AssigneeID != nil && *req.AssigneeID != 0 {
				var eligible bool
				if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM staff_access a JOIN users u ON u.id=a.user_id WHERE u.id=$1 AND u.banned_at IS NULL AND u.system_identity IS NULL AND a.permissions @> ARRAY['support.read','support.reply'])`, *req.AssigneeID).Scan(&eligible); err != nil {
					s.internalError(w, r, err)
					return
				}
				if !eligible {
					writeError(w, 422, "invalid_assignee", "assignee must have active support access")
					return
				}
			}
			_, err = tx.Exec(ctx, `UPDATE support_tickets SET status=CASE WHEN $2='' THEN status ELSE $2 END,priority=CASE WHEN $3='' THEN priority ELSE $3 END,assignee_id=CASE WHEN $4::bigint IS NULL THEN assignee_id ELSE nullif($4,0) END,revision=revision+1,updated_at=now() WHERE id=$1`, id, req.Status, req.Priority, req.AssigneeID)
		} else {
			var req struct {
				Message  string `json:"message"`
				Internal bool   `json:"internal"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			if req.Internal && !internal {
				writeError(w, 403, "forbidden", "support.internal required")
				return
			}
			isInternal = req.Internal
			req.Message = strings.TrimSpace(req.Message)
			if req.Message == "" || utf8.RuneCountInString(req.Message) > 5000 {
				writeError(w, 422, "validation", "message: 1-5000 characters")
				return
			}
			if t.Status == "closed" || t.Status == "resolved" {
				writeError(w, 409, "closed", "reopen ticket before replying")
				return
			}
			_, err = tx.Exec(ctx, `INSERT INTO support_replies(ticket_id,author_id,staff,body,internal) VALUES($1,$2,$3,$4,$5)`, id, uid, staff, req.Message, req.Internal)
			if err == nil {
				_, err = tx.Exec(ctx, `UPDATE support_tickets SET updated_at=now(),revision=revision+1 WHERE id=$1`, id)
			}
		}
		if err == nil && staff {
			details, _ := json.Marshal(map[string]any{"ticket_id": id, "internal": isInternal, "previous_revision": t.Revision})
			err = s.store.AppendAuditTx(ctx, tx, store.AuditEntry{ActorID: uid, ActorRole: actor.Role, Action: "support." + strings.ToLower(r.Method), Target: r.URL.Path, Details: details, Status: 204, IP: clientIP(r), UserAgent: r.UserAgent()})
		}
		if err == nil {
			deliveries, err = ticketNotify(ctx, tx, id, uid, isInternal)
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		s.deliverTicketNotifications(ctx, deliveries)
		w.WriteHeader(204)
	}
}

func validTicketStatus(v string) bool {
	switch v {
	case "open", "triaged", "in_progress", "waiting", "resolved", "closed":
		return true
	}
	return false
}
func validTicketKind(v string) bool { return v == "support" || v == "bug" || v == "appeal" }
func validTicketPriority(v string) bool {
	return v == "low" || v == "normal" || v == "high" || v == "critical"
}

type ticketDelivery struct{ user, id int64 }

func ticketNotify(ctx context.Context, tx pgx.Tx, id, actor int64, internal bool) ([]ticketDelivery, error) {
	rows, err := tx.Query(ctx, `INSERT INTO notifications(user_id,type,actor_id,ticket_id,body)
 SELECT recipient,'ticket_update',$2::bigint,$1::bigint,'Обращение #' || ($1::bigint)::text || ' обновлено'
 FROM (
  SELECT owner_id AS recipient FROM support_tickets WHERE id=$1 AND NOT $3::boolean
  UNION
  SELECT a.user_id FROM support_tickets t JOIN staff_access a ON (t.assignee_id IS NULL OR t.assignee_id=a.user_id)
  JOIN users u ON u.id=a.user_id WHERE t.id=$1 AND a.permissions @> ARRAY['support.read']
  AND (NOT $3 OR a.permissions @> ARRAY['support.internal']) AND u.banned_at IS NULL AND u.system_identity IS NULL
 ) recipients
 WHERE recipient<>$2 AND NOT EXISTS(SELECT 1 FROM notification_settings n WHERE n.user_id=recipient AND 'ticket_update'=ANY(n.muted_types)) RETURNING user_id,id`, id, actor, internal)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ticketDelivery{}
	for rows.Next() {
		var n ticketDelivery
		if err = rows.Scan(&n.user, &n.id); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Server) ticketAssignees(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.Pool().Query(r.Context(), `SELECT u.id,u.username,u.first_name,u.last_name FROM staff_access a JOIN users u ON u.id=a.user_id WHERE a.permissions @> ARRAY['support.read','support.reply'] AND u.banned_at IS NULL AND u.system_identity IS NULL ORDER BY u.id LIMIT 201`)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id int64
		var username, first, last string
		if err = rows.Scan(&id, &username, &first, &last); err != nil {
			s.internalError(w, r, err)
			return
		}
		items = append(items, map[string]any{"id": id, "username": username, "first_name": first, "last_name": last})
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	more := len(items) > 200
	if more {
		items = items[:200]
	}
	writeJSON(w, 200, map[string]any{"items": items, "more": more})
}

// Only publish after the transaction commits; reconnects read the durable rows.
func (s *Server) deliverTicketNotifications(ctx context.Context, deliveries []ticketDelivery) {
	for _, delivery := range deliveries {
		items, err := s.store.Notifications(ctx, delivery.user, delivery.id+1, 1)
		if err != nil || len(items) == 0 || items[0].ID != delivery.id {
			s.log.Warn("support live notification unavailable", "notification_id", delivery.id)
			continue
		}
		if !s.hub.Publish(delivery.user, "notification", items[0]) {
			s.push(delivery.user, pushText(&items[0]))
		}
	}
}
