package httpapi

import (
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"socialnet/internal/store"
	"unicode/utf8"
)

func (s *Server) sharedAlbums(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	pool := s.store.Pool()
	me := userIDFrom(ctx)
	rows, err := pool.Query(ctx, `SELECT json_build_object('id',a.id,'title',a.title,'owner_id',a.owner_id)
 FROM photo_albums a WHERE a.owner_id=$1 OR EXISTS(SELECT 1 FROM album_members am WHERE am.album_id=a.id AND am.user_id=$1) ORDER BY a.id DESC`, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func (s *Server) sharedAlbum(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "aid")
	if !ok {
		return
	}
	ctx := r.Context()
	me := userIDFrom(ctx)
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var owner int64
	err = tx.QueryRow(ctx, `SELECT owner_id FROM photo_albums WHERE id=$1 FOR UPDATE`, id).Scan(&owner)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "album unavailable")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var members []int64
	err = tx.QueryRow(ctx, `SELECT ARRAY(SELECT user_id FROM album_members WHERE album_id=$1 ORDER BY user_id)`, id).Scan(&members)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	allowed := me == owner
	for _, member := range members {
		if member == me {
			allowed = true
		}
	}
	if !allowed {
		writeError(w, 404, "not_found", "album unavailable")
		return
	}
	if r.Method == http.MethodPost {
		s.albumPlan(w, r, tx, id, owner, me)
		return
	}
	if r.Method == http.MethodGet {
		rows, err := tx.Query(ctx, `SELECT ac.media_id::text,ac.author_id,ac.caption FROM album_contributions ac JOIN media m ON ac.media_id=m.id
 WHERE ac.album_id=$1 AND NOT m.archived AND NOT m.is_sticker AND m.upload_purpose<>'message' ORDER BY m.created_at DESC`, id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		photos, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (map[string]any, error) {
			var mid, caption string
			var author int64
			err := row.Scan(&mid, &author, &caption)
			return map[string]any{"media_id": mid, "caption": caption, "author_id": author, "url": store.MediaURL(&mid, "full"), "can_edit": author == me || owner == me}, err
		})
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		rows, err = tx.Query(ctx, `SELECT to_jsonb(a)-'album_id' FROM album_actions a WHERE album_id=$1 ORDER BY id DESC LIMIT 50`, id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		history, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		rows, err = tx.Query(ctx, `SELECT json_build_object('id',id,'title',title,'event_at',event_at,'done',done,'revision',revision,'editable',author_id=$2 OR $3) FROM album_plans WHERE album_id=$1 ORDER BY event_at NULLS LAST,done,id`, id, me, me == owner)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		plans, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, 200, map[string]any{"plans": plans, "owner_id": owner, "members": members, "items": photos, "history": history})
		return
	}
	action := ""
	var media *string
	if chi.URLParam(r, "uid") != "" {
		uid, ok := pathID(w, r, "uid")
		if !ok {
			return
		}
		if me != owner || uid == owner {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
		if r.Method == http.MethodPut {
			action = "invite"
			err = tx.QueryRow(ctx, `INSERT INTO album_members SELECT $1,id FROM users WHERE id=$2 AND banned_at IS NULL ON CONFLICT(album_id,user_id) DO UPDATE SET user_id=excluded.user_id RETURNING user_id`, id, uid).Scan(&uid)
		} else {
			action = "revoke"
			_, err = tx.Exec(ctx, `DELETE FROM album_members WHERE album_id=$1 AND user_id=$2`, id, uid)
			if err == nil {
				_, err = tx.Exec(ctx, `DELETE FROM album_contributions WHERE album_id=$1 AND author_id=$2`, id, uid)
			}
		}
	} else {
		mid := chi.URLParam(r, "photo")
		media = &mid
		if !validUUID(mid) {
			writeError(w, 404, "not_found", "photo unavailable")
			return
		}
		var found string
		if r.Method == http.MethodPut {
			action = "save"
			var in struct {
				Caption string `json:"caption"`
			}
			if !decodeJSON(w, r, &in) {
				return
			}
			if utf8.RuneCountInString(in.Caption) > 500 {
				writeError(w, 422, "validation_failed", "caption too long")
				return
			}
			err = tx.QueryRow(ctx, `INSERT INTO album_contributions(album_id,media_id,author_id,caption)
 SELECT $1,m.id,m.owner_id,$4 FROM media m WHERE m.id=$2 AND NOT m.archived AND NOT m.is_sticker AND m.upload_purpose<>'message'
 AND (m.owner_id=$3 OR ($5 AND EXISTS(SELECT 1 FROM album_contributions WHERE album_id=$1 AND media_id=$2)))
 ON CONFLICT(album_id,media_id) DO UPDATE SET caption=excluded.caption RETURNING media_id::text`, id, mid, me, in.Caption, me == owner).Scan(&found)
		} else {
			action = "remove"
			err = tx.QueryRow(ctx, `DELETE FROM album_contributions WHERE album_id=$1 AND media_id=$2 AND (author_id=$3 OR $4) RETURNING media_id::text`, id, mid, me, me == owner).Scan(&found)
		}
	}
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "photo unavailable")
		return
	}
	if err == nil {
		_, err = tx.Exec(ctx, `INSERT INTO album_actions(album_id,actor_id,action,media_id) VALUES($1,$2,$3,$4)`, id, me, action, media)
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
