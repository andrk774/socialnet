package httpapi

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/store"
)

func (s *Server) communityAccess(w http.ResponseWriter, r *http.Request, cid int64) (*store.Community, bool) {
	c, err := s.store.CommunityByID(r.Context(), userIDFrom(r.Context()), cid)
	if errors.Is(err, store.ErrNotFound) || err == nil && (c.Hidden || c.Visibility == "closed" && c.MyRole == "") {
		writeError(w, 404, "not_found", "community unavailable")
		return nil, false
	}
	if err != nil {
		s.internalError(w, r, err)
		return nil, false
	}
	return c, true
}

func (s *Server) handleCommunityTopics(w http.ResponseWriter, r *http.Request) {
	cid, ok := pathID(w, r, "cid")
	if !ok {
		return
	}
	c, ok := s.communityAccess(w, r, cid)
	if !ok {
		return
	}
	ctx := r.Context()
	pool := s.store.Pool()
	user := userIDFrom(ctx)
	policy := sectionPolicy{"everyone", "member"}
	err := pool.QueryRow(ctx, `SELECT read_role,write_role FROM community_sections WHERE community_id=$1 AND section='discussions'`, cid).Scan(&policy.ReadRole, &policy.WriteRole)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		s.internalError(w, r, err)
		return
	}
	admin := store.RoleAtLeast(c.MyRole, "admin")
	moderate := store.RoleAtLeast(c.MyRole, "moderator")
	if !admin && policy.ReadRole != "everyone" && !store.RoleAtLeast(c.MyRole, policy.ReadRole) {
		writeError(w, 404, "not_found", "section unavailable")
		return
	}
	write := admin || store.RoleAtLeast(c.MyRole, policy.WriteRole)
	var tid int64
	if chi.URLParam(r, "tid") != "" {
		tid, ok = pathID(w, r, "tid")
		if !ok {
			return
		}
	}
	if r.Method == http.MethodPut {
		if !moderate {
			writeError(w, 403, "forbidden", "moderator required")
			return
		}
		var in struct {
			Pinned *bool `json:"pinned"`
			Closed *bool `json:"closed"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		if in.Pinned == nil && in.Closed == nil {
			writeError(w, 422, "validation_failed", "missing action")
			return
		}
		tag, err := pool.Exec(ctx, `UPDATE community_topics SET pinned=coalesce($3,pinned),closed=coalesce($4,closed) WHERE community_id=$1 AND id=$2`, cid, tid, in.Pinned, in.Closed)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if tag.RowsAffected() == 0 {
			writeError(w, 404, "not_found", "topic unavailable")
			return
		}
		w.WriteHeader(204)
		return
	}
	if r.Method == http.MethodPost {
		if !write {
			writeError(w, 403, "forbidden", "write access required")
			return
		}
		var in struct {
			Title string `json:"title"`
			Body  string `json:"body"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		in.Title = strings.TrimSpace(in.Title)
		in.Body = strings.TrimSpace(in.Body)
		if in.Body == "" || utf8.RuneCountInString(in.Body) > 10000 || tid == 0 && (in.Title == "" || utf8.RuneCountInString(in.Title) > 120) {
			writeError(w, 422, "validation_failed", "invalid topic or reply")
			return
		}
		var id int64
		if tid == 0 {
			err = pool.QueryRow(ctx, `INSERT INTO community_topics(community_id,author_id,title,body) VALUES($1,$2,$3,$4) RETURNING id`, cid, user, in.Title, in.Body).Scan(&id)
		} else {
			err = pool.QueryRow(ctx, `INSERT INTO community_topic_replies(topic_id,author_id,body)
 SELECT id,$3,$4 FROM community_topics WHERE community_id=$1 AND id=$2 AND NOT closed FOR SHARE RETURNING id`, cid, tid, user, in.Body).Scan(&id)
		}
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 409, "topic_unavailable", "topic closed or unavailable")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 201, map[string]int64{"id": id})
		return
	}
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	limit := pageParams(r).Limit
	if offset < 0 || offset > 10000000 {
		writeError(w, 422, "validation_failed", "invalid offset")
		return
	}
	var rows pgx.Rows
	if tid == 0 {
		rows, err = pool.Query(ctx, `SELECT to_jsonb(t)-'community_id' FROM community_topics t WHERE community_id=$1 ORDER BY pinned DESC,id DESC LIMIT $2 OFFSET $3`, cid, limit+1, offset)
	} else {
		var exists bool
		err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM community_topics WHERE community_id=$1 AND id=$2)`, cid, tid).Scan(&exists)
		if err == nil && !exists {
			writeError(w, 404, "not_found", "topic unavailable")
			return
		}
		if err == nil {
			rows, err = pool.Query(ctx, `SELECT to_jsonb(t)-'topic_id' FROM community_topic_replies t WHERE topic_id=$1 ORDER BY id LIMIT $2 OFFSET $3`, tid, limit+1, offset)
		}
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	data, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var next *int
	if len(data) > limit {
		data = data[:limit]
		offset += limit
		next = &offset
	}
	writeJSON(w, 200, map[string]any{"items": data, "next_offset": next, "can_write": write, "can_moderate": moderate})
}
