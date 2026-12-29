package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"socialnet/internal/store"
)

// Pick the oldest private namesake deterministically. A public collection,
// including one the owner just published, is never an implicit save target.
const privateIdeas = `SELECT id FROM collections
 WHERE owner_id=$1 AND visibility='private' AND title='Идеи'
 ORDER BY id LIMIT 1`

// A collection stores references, not permission. Use the same discovery
// restrictions as the feed, without aging out a previously saved card.
func savedIdeaIDs(ctx context.Context, tx pgx.Tx, me, cid int64) ([]int64, error) {
	var targets []string
	err := tx.QueryRow(ctx, `SELECT ARRAY(SELECT target FROM collection_items
        WHERE collection_id=$1 AND kind='post' ORDER BY id DESC LIMIT 200)`, cid).Scan(&targets)
	if err != nil {
		return nil, err
	}
	ids := make([]int64, 0, len(targets))
	for _, target := range targets {
		if id, err := strconv.ParseInt(target, 10, 64); err == nil && id > 0 {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return ids, nil
	}
	rows, err := tx.Query(ctx, `SELECT p.id`+store.IdeasPublicFrom+
		` AND p.id=ANY($3::bigint[]) ORDER BY p.id DESC`, me, time.Unix(0, 0).UTC(), ids)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

func (s *Server) handleIdeasSaved(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := userIDFrom(ctx)
	read, save := r.Method == http.MethodGet, r.Method == http.MethodPut
	var id int64
	if !read {
		if !save && r.Method != http.MethodDelete {
			writeError(w, 405, "method_not_allowed", "method not allowed")
			return
		}
		var ok bool
		if id, ok = pathID(w, r, "id"); !ok {
			return
		}
	}
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	lock := " FOR SHARE"
	if !read {
		// A row lock alone cannot serialize two first saves when no collection
		// exists yet. The transaction lock also orders saves against removals.
		_, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "ideas:"+strconv.FormatInt(me, 10))
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		lock = " FOR UPDATE"
	}
	var cid int64
	err = tx.QueryRow(ctx, privateIdeas+lock, me).Scan(&cid)
	if errors.Is(err, pgx.ErrNoRows) {
		err = nil
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if read {
		ids := []int64{}
		if cid != 0 {
			ids, err = savedIdeaIDs(ctx, tx, me, cid)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			if ids == nil {
				ids = []int64{}
			}
		}
		if err = tx.Commit(ctx); err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"collection_id": cid, "post_ids": ids})
		return
	}
	target := strconv.FormatInt(id, 10)
	if save {
		var visible int64
		err = tx.QueryRow(ctx, `SELECT p.id`+store.IdeasPublicFrom+`
            AND p.id=$3 FOR SHARE OF p,a`, me, time.Unix(0, 0).UTC(), id).Scan(&visible)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "idea not accessible")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if cid == 0 {
			err = tx.QueryRow(ctx, `INSERT INTO collections(owner_id,title,visibility)
                VALUES($1,'Идеи','private') RETURNING id`, me).Scan(&cid)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
		}
		// Older collection forms accepted non-canonical decimal IDs. Match
		// those too, and allow an idempotent retry even at the collection limit.
		var count int
		var exists bool
		err = tx.QueryRow(ctx, `SELECT count(*),count(*) FILTER(
             WHERE kind='post' AND ltrim(target,'+0')=$2)>0
             FROM collection_items WHERE collection_id=$1`, cid, target).Scan(&count, &exists)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if !exists {
			if count >= 200 {
				writeError(w, 422, "limit", "200 items per collection")
				return
			}
			_, err = tx.Exec(ctx, `INSERT INTO collection_items(collection_id,kind,target)
               VALUES($1,'post',$2) ON CONFLICT DO NOTHING`, cid, target)
		}
	} else if cid != 0 {
		// Removing a stale reference must work even after the post is hidden.
		_, err = tx.Exec(ctx, `DELETE FROM collection_items WHERE collection_id=$1
               AND kind='post' AND ltrim(target,'+0')=$2`, cid, target)
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"collection_id": cid, "saved": save})
}
