package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/store"
)

type collection struct {
	ID         int64  `json:"id"`
	OwnerID    int64  `json:"owner_id"`
	Title      string `json:"title"`
	Visibility string `json:"visibility"`
}
type collectionItem struct {
	ID      int64  `json:"id"`
	Kind    string `json:"kind"`
	Target  string `json:"target"`
	Content any    `json:"content"`
}

func (s *Server) collectionContent(ctx context.Context, user int64, kind, target string) (any, error) {
	switch kind {
	case "post":
		id, err := strconv.ParseInt(target, 10, 64)
		if err != nil || id <= 0 {
			return nil, store.ErrNotFound
		}
		return s.store.PostForViewer(ctx, user, id)
	case "photo":
		if !validUUID(target) {
			return nil, store.ErrNotFound
		}
		ok, err := s.store.MediaAccess(ctx, user, target)
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, store.ErrNotFound
		}
		return map[string]string{"url": "/media/" + target + "/full", "thumb_url": "/media/" + target + "/thumb"}, nil
	case "video":
		if !validUUID(target) {
			return nil, store.ErrNotFound
		}
		v, err := s.store.Video(ctx, target)
		if err != nil {
			return nil, err
		}
		ok, err := s.videoVisible(ctx, user, v)
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, store.ErrNotFound
		}
		return v, nil
	case "link":
		u, err := url.Parse(target)
		if err != nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
			return nil, store.ErrNotFound
		}
		return map[string]string{"url": target}, nil
	}
	return nil, store.ErrNotFound
}

func (s *Server) handleCollections(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	pool := s.store.Pool()
	raw := chi.URLParam(r, "cid")
	if raw == "" {
		if r.Method == "POST" {
			var c collection
			if !decodeJSON(w, r, &c) {
				return
			}
			c.Title = strings.TrimSpace(c.Title)
			if c.Title == "" || len([]rune(c.Title)) > 100 || (c.Visibility != "private" && c.Visibility != "public") {
				writeError(w, 422, "invalid_collection", "invalid title or visibility")
				return
			}
			err := pool.QueryRow(r.Context(), `INSERT INTO collections(owner_id,title,visibility) VALUES($1,$2,$3) RETURNING id`, me, c.Title, c.Visibility).Scan(&c.ID)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			c.OwnerID = me
			writeJSON(w, 201, c)
			return
		}
		rows, err := pool.Query(r.Context(), `SELECT id,owner_id,title,visibility FROM collections WHERE owner_id=$1 ORDER BY id DESC LIMIT 200`, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		out := []collection{}
		for rows.Next() {
			var c collection
			if err := rows.Scan(&c.ID, &c.OwnerID, &c.Title, &c.Visibility); err != nil {
				s.internalError(w, r, err)
				return
			}
			out = append(out, c)
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": out})
		return
	}
	id, ok := pathID(w, r, "cid")
	if !ok {
		return
	}
	var c collection
	err := pool.QueryRow(r.Context(), `SELECT id,owner_id,title,visibility FROM collections WHERE id=$1 AND(owner_id=$2 OR visibility='public')`, id, me).Scan(&c.ID, &c.OwnerID, &c.Title, &c.Visibility)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "collection not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.Method != "GET" && c.OwnerID != me {
		writeError(w, 403, "forbidden", "owner required")
		return
	}
	switch r.Method {
	case "DELETE":
		if item := chi.URLParam(r, "item"); item != "" {
			iid, ok := pathID(w, r, "item")
			if !ok {
				return
			}
			_, err = pool.Exec(r.Context(), `DELETE FROM collection_items WHERE collection_id=$1 AND id=$2`, id, iid)
		} else {
			_, err = pool.Exec(r.Context(), `DELETE FROM collections WHERE id=$1 AND owner_id=$2`, id, me)
		}
	case "PATCH":
		var req collection
		if !decodeJSON(w, r, &req) {
			return
		}
		req.Title = strings.TrimSpace(req.Title)
		if req.Title == "" || len([]rune(req.Title)) > 100 || (req.Visibility != "public" && req.Visibility != "private") {
			writeError(w, 422, "invalid_collection", "invalid collection")
			return
		}
		_, err = pool.Exec(r.Context(), `UPDATE collections SET title=$2,visibility=$3 WHERE id=$1 AND owner_id=$4`, id, req.Title, req.Visibility, me)
	case "POST":
		var item collectionItem
		if !decodeJSON(w, r, &item) {
			return
		}
		item.Target = strings.TrimSpace(item.Target)
		if len(item.Target) > 2048 {
			writeError(w, 422, "invalid_target", "target too long")
			return
		}
		_, err = s.collectionContent(r.Context(), me, item.Kind, item.Target)
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, 404, "not_found", "content not accessible")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		// Row lock serializes the item limit with concurrent additions.
		tx, e := pool.Begin(r.Context())
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		defer func() { _ = tx.Rollback(r.Context()) }()
		_, err = tx.Exec(r.Context(), `SELECT id FROM collections WHERE id=$1 FOR UPDATE`, id)
		if err == nil {
			var n int
			err = tx.QueryRow(r.Context(), `SELECT count(*) FROM collection_items WHERE collection_id=$1`, id).Scan(&n)
			if err == nil && n >= 200 {
				writeError(w, 422, "limit", "200 items per collection")
				return
			}
		}
		if err == nil {
			_, err = tx.Exec(r.Context(), `INSERT INTO collection_items(collection_id,kind,target) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, id, item.Kind, item.Target)
		}
		if err == nil {
			err = tx.Commit(r.Context())
		}
	case "GET":
		rows, e := pool.Query(r.Context(), `SELECT id,kind,target FROM collection_items WHERE collection_id=$1 ORDER BY id DESC LIMIT 200`, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		rawItems := []collectionItem{}
		for rows.Next() {
			var item collectionItem
			if e = rows.Scan(&item.ID, &item.Kind, &item.Target); e != nil {
				break
			}
			rawItems = append(rawItems, item)
		}
		rows.Close()
		if e == nil {
			e = rows.Err()
		}
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		out := []collectionItem{}
		for _, item := range rawItems {
			item.Content, e = s.collectionContent(r.Context(), me, item.Kind, item.Target)
			if errors.Is(e, store.ErrNotFound) {
				continue
			}
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			out = append(out, item)
		}
		writeJSON(w, 200, map[string]any{"collection": c, "items": out})
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}
