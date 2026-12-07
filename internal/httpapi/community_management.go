package httpapi

import (
	"encoding/json"
	"github.com/go-chi/chi/v5/middleware"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

type communitySettings struct {
	Messages bool     `json:"messages_enabled"`
	Bot      bool     `json:"bot_enabled"`
	LongPoll bool     `json:"longpoll_enabled"`
	Events   []string `json:"events"`
}

// Record successful community mutations without persisting request bodies or secrets.
func (s *Server) communityAudit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
		if len(parts) < 4 || parts[2] != "communities" || r.Method == "GET" {
			next.ServeHTTP(w, r)
			return
		}
		id, e := strconv.ParseInt(parts[3], 10, 64)
		if e != nil {
			next.ServeHTTP(w, r)
			return
		}
		role, e := s.store.CommunityRole(r.Context(), id, userIDFrom(r.Context()))
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if role == "" {
			role = "visitor"
		}
		wrapped := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(wrapped, r)
		if wrapped.Status() >= 200 && wrapped.Status() < 300 {
			_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO community_audit(community_id,actor_id,role,action) SELECT id,$2,$3,$4 FROM communities WHERE id=$1`, id, userIDFrom(r.Context()), role, r.Method+" /"+strings.Join(parts[4:], "/"))
			if err != nil {
				s.log.Error("community audit", "err", err)
			}
		}
	})
}

func (s *Server) handleCommunityManagement(w http.ResponseWriter, r *http.Request) {
	c, ok := s.communityAdmin(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	pool := s.store.Pool()
	if _, err := pool.Exec(ctx, `INSERT INTO community_management(community_id) VALUES($1) ON CONFLICT DO NOTHING`, c.ID); err != nil {
		s.internalError(w, r, err)
		return
	}
	var v communitySettings
	if r.Method == "PUT" {
		if !decodeJSON(w, r, &v) {
			return
		}
		if len(v.Events) > len(callbackEvents) {
			writeError(w, 422, "invalid_events", "invalid events")
			return
		}
		for _, e := range v.Events {
			if !slices.Contains(callbackEvents, e) {
				writeError(w, 422, "invalid_events", "invalid events")
				return
			}
		}
		if v.Events == nil {
			v.Events = []string{}
		}
		_, err := pool.Exec(ctx, `UPDATE community_management SET messages_enabled=$2,bot_enabled=$3,longpoll_enabled=$4,events=$5 WHERE community_id=$1`, c.ID, v.Messages, v.Bot, v.LongPoll, v.Events)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	if err := pool.QueryRow(ctx, `SELECT messages_enabled,bot_enabled,longpoll_enabled,events FROM community_management WHERE community_id=$1`, c.ID).Scan(&v.Messages, &v.Bot, &v.LongPoll, &v.Events); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, v)
}

func (s *Server) handleCommunityPeople(w http.ResponseWriter, r *http.Request) {
	c, ok := s.communityAdmin(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	pool := s.store.Pool()
	table := "community_invitations"
	if strings.HasSuffix(r.URL.Path, "/bans") {
		table = "community_bans"
	}
	if r.Method == "POST" {
		var v struct {
			Username string `json:"username"`
			Remove   bool   `json:"remove"`
			Reason   string `json:"reason"`
		}
		if !decodeJSON(w, r, &v) {
			return
		}
		if len([]rune(v.Reason)) > 500 {
			writeError(w, 422, "invalid_reason", "max 500 characters")
			return
		}
		tx, err := pool.Begin(ctx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		var uid int64
		if err = tx.QueryRow(ctx, `SELECT id FROM users WHERE username=$1 AND banned_at IS NULL AND bot_community_id IS NULL FOR UPDATE`, strings.ToLower(strings.TrimSpace(v.Username))).Scan(&uid); err != nil {
			writeError(w, 404, "not_found", "user not found")
			return
		}
		var role string
		err = tx.QueryRow(ctx, `SELECT COALESCE((SELECT role FROM community_members WHERE community_id=$1 AND user_id=$2),'')`, c.ID, uid).Scan(&role)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if uid == c.OwnerID || (role == "admin" && c.MyRole != "owner") {
			writeError(w, 403, "forbidden", "cannot manage this member")
			return
		}
		if v.Remove {
			_, err = tx.Exec(ctx, `DELETE FROM `+table+` WHERE community_id=$1 AND user_id=$2`, c.ID, uid)
		} else if table == "community_bans" {
			_, err = tx.Exec(ctx, `INSERT INTO community_bans(community_id,user_id,reason) VALUES($1,$2,$3) ON CONFLICT(community_id,user_id) DO UPDATE SET reason=$3`, c.ID, uid, v.Reason)
			if err == nil {
				_, err = tx.Exec(ctx, `DELETE FROM community_members WHERE community_id=$1 AND user_id=$2`, c.ID, uid)
			}
			if err == nil {
				_, err = tx.Exec(ctx, `DELETE FROM community_invitations WHERE community_id=$1 AND user_id=$2`, c.ID, uid)
			}
			if err == nil {
				_, err = tx.Exec(ctx, `DELETE FROM community_join_requests WHERE community_id=$1 AND user_id=$2`, c.ID, uid)
			}
		} else {
			var banned bool
			err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM community_bans WHERE community_id=$1 AND user_id=$2)`, c.ID, uid).Scan(&banned)
			if banned || role != "" {
				writeError(w, 409, "invalid_invitation", "user is a member or banned")
				return
			}
			if err == nil {
				_, err = tx.Exec(ctx, `INSERT INTO community_invitations(community_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, c.ID, uid)
			}
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	after, _ := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
	rows, err := pool.Query(ctx, `SELECT u.id,u.username,u.first_name,u.last_name,x.created_at FROM `+table+` x JOIN users u ON u.id=x.user_id WHERE x.community_id=$1 AND u.id>$2 ORDER BY u.id LIMIT 50`, c.ID, after)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	var cursor int64
	for rows.Next() {
		var id int64
		var username, first, last string
		var created time.Time
		if err = rows.Scan(&id, &username, &first, &last, &created); err != nil {
			s.internalError(w, r, err)
			return
		}
		cursor = id
		out = append(out, map[string]any{"id": id, "username": username, "first_name": first, "last_name": last, "created_at": created})
	}
	if rows.Err() != nil {
		s.internalError(w, r, rows.Err())
		return
	}
	writeJSON(w, 200, map[string]any{"items": out, "next_cursor": cursor})
}

func (s *Server) handleCommunityAudit(w http.ResponseWriter, r *http.Request) {
	c, ok := s.communityAdmin(w, r)
	if !ok {
		return
	}
	before, _ := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
	days, _ := strconv.Atoi(r.URL.Query().Get("days"))
	if days < 0 || days > 3650 {
		days = 0
	}
	rows, err := s.store.Pool().Query(r.Context(), `SELECT a.id,COALESCE(u.username,'deleted'),a.role,a.action,a.created_at FROM community_audit a LEFT JOIN users u ON u.id=a.actor_id WHERE community_id=$1 AND ($2::bigint=0 OR a.id<$2) AND ($3='' OR a.role=$3) AND ($4='' OR strpos(a.action,$4)>0) AND ($5::int=0 OR a.created_at>now()-make_interval(days=>$5)) ORDER BY a.id DESC LIMIT 50`, c.ID, before, r.URL.Query().Get("role"), r.URL.Query().Get("action"), days)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id int64
		var name, role, action string
		var at time.Time
		if err = rows.Scan(&id, &name, &role, &action, &at); err != nil {
			s.internalError(w, r, err)
			return
		}
		out = append(out, map[string]any{"id": id, "username": name, "role": role, "action": action, "created_at": at})
	}
	if rows.Err() != nil {
		s.internalError(w, r, rows.Err())
		return
	}
	writeJSON(w, 200, map[string]any{"items": out})
}

func (s *Server) handleCommunityLongPoll(w http.ResponseWriter, r *http.Request) {
	c, ok := s.communityAdmin(w, r)
	if !ok {
		return
	}
	after, _ := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
	wait, _ := strconv.Atoi(r.URL.Query().Get("wait"))
	if wait < 0 || wait > 20 {
		wait = 20
	}
	deadline := time.Now().Add(time.Duration(wait) * time.Second)
	for {
		role, roleErr := s.store.CommunityRole(r.Context(), c.ID, userIDFrom(r.Context()))
		if roleErr != nil {
			s.internalError(w, r, roleErr)
			return
		}
		if role != "owner" && role != "admin" {
			writeError(w, 403, "forbidden", "admin required")
			return
		}
		var enabled bool
		if err := s.store.Pool().QueryRow(r.Context(), `SELECT COALESCE((SELECT longpoll_enabled FROM community_management WHERE community_id=$1),false)`, c.ID).Scan(&enabled); err != nil {
			s.internalError(w, r, err)
			return
		}
		if !enabled {
			writeError(w, 409, "disabled", "Long Poll is disabled")
			return
		}
		rows, err := s.store.Pool().Query(r.Context(), `SELECT id,type,object FROM community_event_log WHERE community_id=$1 AND id>$2 AND created_at>now()-interval '7 days' ORDER BY id LIMIT 100`, c.ID, after)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		out := []map[string]any{}
		for rows.Next() {
			var id int64
			var typ string
			var body json.RawMessage
			if err = rows.Scan(&id, &typ, &body); err != nil {
				break
			}
			after = id
			out = append(out, map[string]any{"id": id, "type": typ, "object": body})
		}
		rows.Close()
		if err == nil {
			err = rows.Err()
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if len(out) > 0 || time.Now().After(deadline) {
			writeJSON(w, 200, map[string]any{"items": out, "cursor": after})
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-time.After(time.Second):
		}
	}
}

func (s *Server) handleMyCommunityInvitations(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.Pool().Query(r.Context(), `SELECT c.id,c.name,c.slug FROM community_invitations i JOIN communities c ON c.id=i.community_id WHERE i.user_id=$1 ORDER BY i.created_at DESC LIMIT 100`, userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id int64
		var name, slug string
		if err = rows.Scan(&id, &name, &slug); err != nil {
			s.internalError(w, r, err)
			return
		}
		out = append(out, map[string]any{"id": id, "name": name, "slug": slug})
	}
	writeJSON(w, 200, map[string]any{"items": out})
}
func (s *Server) handleAcceptCommunityInvitation(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		Accept bool `json:"accept"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var uid int64
	err = tx.QueryRow(r.Context(), `DELETE FROM community_invitations WHERE community_id=$1 AND user_id=$2 RETURNING user_id`, id, userIDFrom(r.Context())).Scan(&uid)
	if err != nil {
		writeError(w, 404, "not_found", "invitation not found")
		return
	}
	if v.Accept {
		_, err = tx.Exec(r.Context(), `INSERT INTO community_members(community_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, id, uid)
	}
	if err == nil {
		err = tx.Commit(r.Context())
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if v.Accept {
		s.emit(r.Context(), id, "group_join", map[string]int64{"user_id": uid})
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}
