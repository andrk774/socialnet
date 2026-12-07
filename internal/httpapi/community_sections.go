package httpapi

import (
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"socialnet/internal/store"
	"strings"
	"time"
)

var communitySections = map[string]bool{"wiki": true, "discussions": true, "photos": true, "videos": true, "files": true, "events": true}

type communityPage struct {
	ID        int64     `json:"id"`
	Title     string    `json:"title"`
	Body      string    `json:"body"`
	Revision  int64     `json:"revision"`
	EditorID  int64     `json:"editor_id"`
	UpdatedAt time.Time `json:"updated_at"`
}
type sectionPolicy struct {
	ReadRole  string `json:"read_role"`
	WriteRole string `json:"write_role"`
}

func (s *Server) handleCommunitySection(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "cid")
	if !ok {
		return
	}
	section := chi.URLParam(r, "section")
	if !communitySections[section] {
		writeError(w, 404, "not_found", "unknown section")
		return
	}
	me := userIDFrom(r.Context())
	ctx := r.Context()
	pool := s.store.Pool()
	c, err := s.store.CommunityByID(ctx, me, id)
	if errors.Is(err, store.ErrNotFound) || (err == nil && (c.Hidden || (c.Visibility == "closed" && c.MyRole == ""))) {
		writeError(w, 404, "not_found", "community not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	policy := sectionPolicy{"everyone", "editor"}
	err = pool.QueryRow(ctx, `SELECT read_role,write_role FROM community_sections WHERE community_id=$1 AND section=$2`, id, section).Scan(&policy.ReadRole, &policy.WriteRole)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		s.internalError(w, r, err)
		return
	}
	manager := store.RoleAtLeast(c.MyRole, "admin")
	canRead := manager || policy.ReadRole == "everyone" || store.RoleAtLeast(c.MyRole, policy.ReadRole)
	canWrite := canRead && (manager || store.RoleAtLeast(c.MyRole, policy.WriteRole))
	if !canRead {
		writeError(w, 404, "not_found", "section not found")
		return
	}
	if strings.HasSuffix(r.URL.Path, "/permissions") {
		if !manager {
			writeError(w, 403, "forbidden", "admin required")
			return
		}
		var p sectionPolicy
		if !decodeJSON(w, r, &p) {
			return
		}
		roles := map[string]bool{"member": true, "editor": true, "moderator": true, "admin": true, "owner": true}
		if (!roles[p.ReadRole] && p.ReadRole != "everyone") || !roles[p.WriteRole] {
			writeError(w, 422, "invalid_role", "invalid role")
			return
		}
		_, err = pool.Exec(ctx, `INSERT INTO community_sections(community_id,section,read_role,write_role) VALUES($1,$2,$3,$4)
 ON CONFLICT(community_id,section) DO UPDATE SET read_role=$3,write_role=$4`, id, section, p.ReadRole, p.WriteRole)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, p)
		return
	}
	if r.Method == "GET" {
		query := `SELECT id,title,body,revision,editor_id,updated_at FROM community_pages WHERE community_id=$1 AND section=$2 ORDER BY id DESC LIMIT 100`
		args := []any{id, section}
		if chi.URLParam(r, "page") != "" {
			pid, ok := pathID(w, r, "page")
			if !ok {
				return
			}
			query = `SELECT p.id,v.title,v.body,v.revision,v.editor_id,v.created_at FROM community_pages p JOIN community_page_versions v ON v.page_id=p.id WHERE p.community_id=$1 AND p.section=$2 AND p.id=$3 ORDER BY v.revision DESC LIMIT 100`
			args = append(args, pid)
		}
		rows, e := pool.Query(ctx, query, args...)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		defer rows.Close()
		out := []communityPage{}
		for rows.Next() {
			var p communityPage
			if e = rows.Scan(&p.ID, &p.Title, &p.Body, &p.Revision, &p.EditorID, &p.UpdatedAt); e != nil {
				s.internalError(w, r, e)
				return
			}
			out = append(out, p)
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": out, "permissions": policy, "can_write": canWrite, "can_manage": manager})
		return
	}
	if !canWrite {
		writeError(w, 403, "forbidden", "section is read only")
		return
	}
	pid := int64(0)
	if chi.URLParam(r, "page") != "" {
		pid, ok = pathID(w, r, "page")
		if !ok {
			return
		}
	}
	if r.Method == "DELETE" {
		_, err = pool.Exec(ctx, `DELETE FROM community_pages WHERE id=$1 AND community_id=$2 AND section=$3`, pid, id, section)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
		return
	}
	var p communityPage
	if !decodeJSON(w, r, &p) {
		return
	}
	p.Title = strings.TrimSpace(p.Title)
	if p.Title == "" || len([]rune(p.Title)) > 120 || len([]rune(p.Body)) > 20000 {
		writeError(w, 422, "invalid_page", "invalid title or body")
		return
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if pid == 0 {
		err = tx.QueryRow(ctx, `INSERT INTO community_pages(community_id,section,title,body,editor_id) VALUES($1,$2,$3,$4,$5) RETURNING id,revision,updated_at`, id, section, p.Title, p.Body, me).Scan(&p.ID, &p.Revision, &p.UpdatedAt)
	} else {
		err = tx.QueryRow(ctx, `UPDATE community_pages SET title=$4,body=$5,editor_id=$6,revision=revision+1,updated_at=now() WHERE id=$1 AND community_id=$2 AND section=$3 AND revision=$7 RETURNING id,revision,updated_at`, pid, id, section, p.Title, p.Body, me, p.Revision).Scan(&p.ID, &p.Revision, &p.UpdatedAt)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "version_conflict", "page changed; reload before saving")
		return
	}
	if err == nil {
		_, err = tx.Exec(ctx, `INSERT INTO community_page_versions(page_id,revision,title,body,editor_id) VALUES($1,$2,$3,$4,$5)`, p.ID, p.Revision, p.Title, p.Body, me)
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	p.EditorID = me
	writeJSON(w, 200, p)
}
