package httpapi

import (
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
)

type platformProject struct {
	ID           int64  `json:"id"`
	Owner        int64  `json:"owner_id"`
	Kind         string `json:"kind"`
	Title        string `json:"title"`
	Instructions string `json:"instructions"`
	Version      string `json:"version"`
	Status       string `json:"status"`
}
type platformSubmission struct {
	ID     int64           `json:"id"`
	Author int64           `json:"author_id"`
	Data   json.RawMessage `json:"data"`
	Status string          `json:"status"`
	Review string          `json:"review"`
}

func (s *Server) platformPrograms(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	uid := userIDFrom(ctx)
	pool := s.store.Pool()
	kind := chi.URLParam(r, "kind")
	if kind != "testers" && kind != "crowd" {
		writeError(w, 404, "not_found", "program not found")
		return
	}
	raw := chi.URLParam(r, "project")
	id, _ := strconv.ParseInt(raw, 10, 64)
	if raw == "" {
		if r.Method == "POST" {
			var v platformProject
			if !decodeJSON(w, r, &v) {
				return
			}
			v.Title = strings.TrimSpace(v.Title)
			v.Instructions = strings.TrimSpace(v.Instructions)
			if utf8.RuneCountInString(v.Title) < 3 || utf8.RuneCountInString(v.Title) > 120 || v.Instructions == "" || utf8.RuneCountInString(v.Instructions) > 10000 || utf8.RuneCountInString(v.Version) > 100 {
				writeError(w, 422, "validation", "title, instructions or version invalid")
				return
			}
			err := pool.QueryRow(ctx, `INSERT INTO platform_projects(owner_id,kind,title,instructions,version) VALUES($1,$2,$3,$4,$5) RETURNING id`, uid, kind, v.Title, v.Instructions, v.Version).Scan(&v.ID)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			v.Owner = uid
			v.Kind = kind
			v.Status = "open"
			writeJSON(w, 201, v)
			return
		}
		before, _ := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
		rows, err := pool.Query(ctx, `SELECT p.id,p.owner_id,p.kind,p.title,p.instructions,p.version,p.status FROM platform_projects p JOIN users u ON u.id=p.owner_id WHERE p.kind=$1 AND u.banned_at IS NULL AND ($2::bigint=0 OR p.id<$2) AND ($3=false OR p.owner_id=$4) ORDER BY p.id DESC LIMIT 50`, kind, before, r.URL.Query().Get("mine") == "true", uid)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		out := []platformProject{}
		for rows.Next() {
			var v platformProject
			if err = rows.Scan(&v.ID, &v.Owner, &v.Kind, &v.Title, &v.Instructions, &v.Version, &v.Status); err != nil {
				s.internalError(w, r, err)
				return
			}
			out = append(out, v)
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": out})
		return
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var p platformProject
	err = tx.QueryRow(ctx, `SELECT p.id,p.owner_id,p.kind,p.title,p.instructions,p.version,p.status FROM platform_projects p JOIN users u ON u.id=p.owner_id WHERE p.id=$1 AND p.kind=$2 AND u.banned_at IS NULL FOR UPDATE OF p`, id, kind).Scan(&p.ID, &p.Owner, &p.Kind, &p.Title, &p.Instructions, &p.Version, &p.Status)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "project not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	owner := p.Owner == uid
	if strings.HasSuffix(r.URL.Path, "/submissions") {
		if r.Method == "GET" {
			before, _ := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
			rows, e := tx.Query(ctx, `SELECT id,author_id,data,status,review FROM platform_submissions WHERE project_id=$1 AND ($2 OR author_id=$3) AND ($4::bigint=0 OR id<$4) ORDER BY id DESC LIMIT 50`, id, owner, uid, before)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			out := []platformSubmission{}
			for rows.Next() {
				var v platformSubmission
				if e = rows.Scan(&v.ID, &v.Author, &v.Data, &v.Status, &v.Review); e != nil {
					rows.Close()
					s.internalError(w, r, e)
					return
				}
				out = append(out, v)
			}
			e = rows.Err()
			rows.Close()
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			writeJSON(w, 200, map[string]any{"items": out, "can_review": owner})
			return
		}
		if owner || p.Status != "open" {
			writeError(w, 409, "closed", "owner cannot participate; project must be open")
			return
		}
		var v map[string]string
		if !decodeJSON(w, r, &v) {
			return
		}
		allowed := map[string]bool{"answer": true}
		required := []string{"answer"}
		if kind == "testers" {
			allowed = map[string]bool{"title": true, "steps": true, "expected": true, "actual": true, "environment": true, "version": true}
			required = []string{"title", "steps", "expected", "actual", "environment", "version"}
		}
		for k, val := range v {
			if !allowed[k] || utf8.RuneCountInString(val) > 5000 {
				writeError(w, 422, "validation", "unknown or oversized field")
				return
			}
			v[k] = strings.TrimSpace(val)
		}
		for _, k := range required {
			if v[k] == "" {
				writeError(w, 422, "validation", "required: "+k)
				return
			}
		}
		data, _ := json.Marshal(v)
		var sid int64
		err = tx.QueryRow(ctx, `INSERT INTO platform_submissions(project_id,author_id,kind,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, id, uid, kind, data).Scan(&sid)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 409, "already_submitted", "answer already submitted")
			return
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 201, map[string]any{"id": sid})
		return
	}
	if r.Method == "PATCH" {
		if !owner {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
		var v struct {
			Status string `json:"status"`
			Review string `json:"review"`
		}
		if !decodeJSON(w, r, &v) {
			return
		}
		sidRaw := chi.URLParam(r, "submission")
		if sidRaw == "" {
			if v.Status != "open" && v.Status != "closed" {
				writeError(w, 422, "validation", "open or closed required")
				return
			}
			_, err = tx.Exec(ctx, `UPDATE platform_projects SET status=$2 WHERE id=$1`, id, v.Status)
		} else {
			valid := v.Status == "accepted" || v.Status == "rejected" || v.Status == "pending"
			if kind == "testers" {
				valid = valid || v.Status == "fixed" || v.Status == "verified" || v.Status == "duplicate"
			}
			if !valid || utf8.RuneCountInString(v.Review) > 2000 {
				writeError(w, 422, "validation", "invalid review")
				return
			}
			sid, _ := strconv.ParseInt(sidRaw, 10, 64)
			tag, e := tx.Exec(ctx, `UPDATE platform_submissions SET status=$3,review=$4 WHERE id=$1 AND project_id=$2`, sid, id, v.Status, v.Review)
			err = e
			if err == nil && tag.RowsAffected() == 0 {
				writeError(w, 404, "not_found", "submission not found")
				return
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
	writeJSON(w, 200, p)
}
