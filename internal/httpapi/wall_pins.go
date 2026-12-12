package httpapi

import (
	"errors"
	"github.com/jackc/pgx/v5"
	"net/http"
	"socialnet/internal/store"
)

func (s *Server) handleWallPin(group bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		ctx := r.Context()
		pool := s.store.Pool()
		can := id == userIDFrom(ctx)
		if group {
			c, ok := s.communityAccess(w, r, id)
			if !ok {
				return
			}
			can = store.RoleAtLeast(c.MyRole, "admin")
		}
		if !can {
			writeError(w, 403, "forbidden", "wall owner or administrator required")
			return
		}
		var err error
		if r.Method == http.MethodDelete {
			_, err = pool.Exec(ctx, "DELETE FROM wall_pins WHERE community=$1 AND wall_id=$2", group, id)
		} else {
			var in struct {
				PostID int64 `json:"post_id"`
			}
			if !decodeJSON(w, r, &in) {
				return
			}
			post, errGet := s.store.PostForViewer(ctx, userIDFrom(ctx), in.PostID)
			if errGet != nil && !errors.Is(errGet, store.ErrNotFound) {
				s.internalError(w, r, errGet)
				return
			}
			if post == nil || group && (post.Community == nil || post.Community.ID != id) || !group && (post.Community != nil || post.Author.ID != id) {
				writeError(w, 404, "not_found", "post unavailable on wall")
				return
			}
			_, err = pool.Exec(ctx, `INSERT INTO wall_pins(community,wall_id,post_id) VALUES($1,$2,$3)
 ON CONFLICT(community,wall_id) DO UPDATE SET post_id=excluded.post_id`, group, id, in.PostID)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
	}
}

func (s *Server) writeWall(w http.ResponseWriter, r *http.Request, id int64, group, can bool, posts []store.Post, limit int) {
	result := struct {
		listResponse[store.Post]
		Pin *store.Post `json:"pinned_post,omitempty"`
		Can bool        `json:"can_pin"`
	}{listResponse: list(posts, limit, postCursor), Can: can}
	if r.URL.Query().Get("before") == "" {
		var pid int64
		err := s.store.Pool().QueryRow(r.Context(), "SELECT post_id FROM wall_pins WHERE community=$1 AND wall_id=$2", group, id).Scan(&pid)
		if err == nil {
			result.Pin, err = s.store.PostForViewer(r.Context(), userIDFrom(r.Context()), pid)
		}
		if err != nil && !errors.Is(err, pgx.ErrNoRows) && !errors.Is(err, store.ErrNotFound) {
			s.internalError(w, r, err)
			return
		}
	}
	writeJSON(w, 200, result)
}
