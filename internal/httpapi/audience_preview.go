package httpapi

import (
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"
	"socialnet/internal/store"
)

func (s *Server) handleAudiencePreview(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	owner := userIDFrom(ctx)
	q := r.URL.Query()
	role := q.Get("as")
	if role != "friend" && role != "subscriber" && role != "guest" {
		writeError(w, 422, "invalid_role", "choose guest, subscriber or friend")
		return
	}
	var before, cid int64
	for k, d := range map[string]*int64{"before": &before, "collection": &cid} {
		if q.Has(k) {
			v, err := strconv.ParseInt(q.Get(k), 10, 64)
			if err != nil || v <= 0 {
				writeError(w, 422, "invalid_id", "invalid "+k)
				return
			}
			*d = v
		}
	}
	u, err := s.store.UserByID(ctx, owner)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	profile := toProfile(u, false, store.Relationship{IFollow: role != "guest", FollowsMe: role == "friend"})
	posts, err := s.store.PreviewWall(ctx, owner, role, before)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	result := map[string]any{"profile": profile, "searchable": u.Searchable, "posts": posts}
	if len(posts) > 50 {
		result["posts"] = posts[:50]
		result["before"] = posts[49].ID
	}
	rows, err := s.store.Pool().Query(ctx, `SELECT id,owner_id,title,visibility FROM collections
 WHERE owner_id=$1 AND visibility='public' ORDER BY id DESC`, owner)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	collections, err := pgx.CollectRows(rows, pgx.RowToStructByPos[collection])
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	result["collections"] = collections
	if cid != 0 {
		ok := false
		for _, c := range collections {
			if c.ID == cid {
				ok = true
				break
			}
		}
		if !ok {
			writeError(w, 404, "not_found", "collection unavailable")
			return
		}
		cards, err := s.store.PreviewCollection(ctx, owner, role, cid)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		result["items"] = cards
	}
	writeJSON(w, 200, result)
}
