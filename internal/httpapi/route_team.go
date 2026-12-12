package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func (s *Server) routeTeam(w http.ResponseWriter, r *http.Request) {
	route, ok := s.visibleRoute(w, r, false)
	if !ok {
		return
	}
	ctx := r.Context()
	uid := userIDFrom(ctx)
	rid := route.ID
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var role string
	err = tx.QueryRow(ctx, `SELECT CASE WHEN owner_id=$2 THEN 'owner' ELSE coalesce((SELECT role FROM route_team WHERE route_id=$1 AND user_id=$2),'') END FROM routes WHERE id=$1 AND deleted_at IS NULL AND hidden_at IS NULL FOR UPDATE`, rid, uid).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && role == "" {
		writeError(w, 404, "not_found", "team unavailable")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.Method == http.MethodGet {
		rows, err := tx.Query(ctx, `SELECT json_build_object('user_id',user_id,'role',role) FROM route_team WHERE route_id=$1 ORDER BY user_id`, rid)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		members, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		rows, err = tx.Query(ctx, `SELECT json_build_object('id',e.id,'author_id',e.author_id,'kind',e.kind,'body',e.body,'state',e.state,'photo_id',m.id)
 FROM route_entries e LEFT JOIN media m ON m.id=e.photo_id AND NOT m.archived AND NOT m.is_sticker AND m.upload_purpose<>'message'
 WHERE e.route_id=$1 AND (e.state='approved' OR $2) ORDER BY e.id`, rid, role != "viewer")
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		entries, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"role": role, "members": members, "items": entries, "gpx_url": route.GPXURL})
		return
	}
	if role == "viewer" || r.Method != http.MethodPost && role != "owner" {
		writeError(w, 403, "forbidden", "role required")
		return
	}
	var created int64
	switch {
	case chi.URLParam(r, "uid") != "":
		member, ok := pathID(w, r, "uid")
		if !ok {
			return
		}
		if member == route.OwnerID {
			writeError(w, 422, "validation_failed", "cannot change owner")
			return
		}
		if r.Method == http.MethodDelete {
			_, err = tx.Exec(ctx, `DELETE FROM route_team WHERE route_id=$1 AND user_id=$2`, rid, member)
		} else {
			var in struct {
				Role string `json:"role"`
			}
			if !decodeJSON(w, r, &in) {
				return
			}
			if in.Role != "viewer" && in.Role != "editor" {
				writeError(w, 422, "validation_failed", "invalid role")
				return
			}
			err = tx.QueryRow(ctx, `INSERT INTO route_team SELECT $1,id,$3 FROM users WHERE id=$2 AND banned_at IS NULL ON CONFLICT(route_id,user_id) DO UPDATE SET role=excluded.role RETURNING user_id`, rid, member, in.Role).Scan(&member)
		}
	case r.Method == http.MethodPost:
		var in struct {
			Kind  string  `json:"kind"`
			Body  string  `json:"body"`
			Photo *string `json:"photo_id"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		in.Body = strings.TrimSpace(in.Body)
		if in.Kind != "proposal" && in.Kind != "report" || in.Body == "" || utf8.RuneCountInString(in.Body) > 10000 || in.Photo != nil && (in.Kind != "report" || !validUUID(*in.Photo)) {
			writeError(w, 422, "validation_failed", "invalid entry")
			return
		}
		err = tx.QueryRow(ctx, `INSERT INTO route_entries(route_id,author_id,kind,body,photo_id)
 SELECT $1,$2,$3,$4,$5::uuid WHERE $5::uuid IS NULL OR EXISTS(SELECT 1 FROM media WHERE id=$5 AND owner_id=$2 AND NOT archived AND NOT is_sticker AND upload_purpose<>'message') RETURNING id`, rid, uid, in.Kind, in.Body, in.Photo).Scan(&created)
	default:
		id, ok := pathID(w, r, "entry")
		if !ok {
			return
		}
		var in struct {
			State string `json:"state"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		if in.State != "approved" && in.State != "rejected" && in.State != "draft" {
			writeError(w, 422, "validation_failed", "invalid decision")
			return
		}
		err = tx.QueryRow(ctx, `UPDATE route_entries SET state=$3 WHERE route_id=$1 AND id=$2 RETURNING id`, rid, id, in.State).Scan(&id)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "resource unavailable")
		return
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if created != 0 {
		writeJSON(w, 201, map[string]int64{"id": created})
		return
	}
	w.WriteHeader(204)
}

func (s *Server) myTeams(w http.ResponseWriter, r *http.Request) {
	rows, err := s.store.Pool().Query(r.Context(), `SELECT json_build_object('id',r.id,'title',r.title)
 FROM routes r LEFT JOIN route_team t ON t.route_id=r.id AND t.user_id=$1
 WHERE (r.owner_id=$1 OR t.user_id IS NOT NULL) AND r.deleted_at IS NULL AND r.hidden_at IS NULL ORDER BY r.seq DESC`, userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	data, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": data})
}
