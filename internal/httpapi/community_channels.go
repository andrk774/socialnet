package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"socialnet/internal/store"
)

// A channel uses the discussion section's access rules. A subscriber earns
// its display badge only, never a staff role or access to a private section.
func (s *Server) communityChannels(w http.ResponseWriter, r *http.Request, cid, user int64, role string) {
	ctx := r.Context()
	pool := s.store.Pool()
	admin := store.RoleAtLeast(role, "admin")
	if r.Method == "GET" {
		rows, err := pool.Query(ctx, `SELECT ch.id,ch.title,ch.badge,i.user_id IS NOT NULL AS subscribed
   FROM community_channels ch LEFT JOIN community_interests i ON i.channel_id=ch.id AND i.user_id=$2
   WHERE ch.community_id=$1 ORDER BY ch.id`, cid, user)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		channels, err := pgx.CollectRows(rows, pgx.RowToMap)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"items": channels, "admin": admin, "member": role != ""})
		return
	}
	if role == "" || (r.Method != "PUT" && !admin) {
		writeError(w, 403, "forbidden", "Нет доступа к действию")
		return
	}
	if r.Method == "POST" {
		var in struct {
			Title string `json:"title"`
			Badge string `json:"badge"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		title, badge := strings.TrimSpace(in.Title), strings.TrimSpace(in.Badge)
		if title == "" || badge == "" || utf8.RuneCountInString(title) > 48 || utf8.RuneCountInString(badge) > 32 {
			writeError(w, 422, "invalid", "Проверьте название и роль")
			return
		}
		tx, err := pool.Begin(ctx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		if _, err = tx.Exec(ctx, "SELECT id FROM communities WHERE id=$1 FOR UPDATE", cid); err != nil {
			s.internalError(w, r, err)
			return
		}
		var id int64
		err = tx.QueryRow(ctx, `INSERT INTO community_channels(community_id,title,badge)
    SELECT $1,$2,$3 WHERE (SELECT count(*) FROM community_channels WHERE community_id=$1)<30 RETURNING id`, cid, title, badge).Scan(&id)
		var dbErr *pgconn.PgError
		if errors.Is(err, pgx.ErrNoRows) || (errors.As(err, &dbErr) && dbErr.Code == "23505") {
			writeError(w, 409, "conflict", "Такой канал уже есть или достигнут лимит в 30 каналов")
			return
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 201, map[string]int64{"id": id})
		return
	}
	channel, ok := pathID(w, r, "channel")
	if !ok {
		return
	}
	if r.Method == "DELETE" {
		tx, err := pool.Begin(ctx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		tag, err := tx.Exec(ctx, "SELECT id FROM community_channels WHERE community_id=$1 AND id=$2 FOR UPDATE", cid, channel)
		if err == nil && tag.RowsAffected() == 0 {
			writeError(w, 404, "not_found", "Канал недоступен")
			return
		}
		if err == nil {
			_, err = tx.Exec(ctx, "UPDATE community_topics SET channel_id=NULL WHERE community_id=$1 AND channel_id=$2", cid, channel)
		}
		if err == nil {
			_, err = tx.Exec(ctx, "DELETE FROM community_channels WHERE community_id=$1 AND id=$2", cid, channel)
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	} else {
		var in struct {
			Subscribed *bool `json:"subscribed"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		if in.Subscribed == nil {
			writeError(w, 422, "invalid", "Выберите действие")
			return
		}
		var err error
		if *in.Subscribed {
			var tag pgconn.CommandTag
			tag, err = pool.Exec(ctx, `INSERT INTO community_interests(community_id,channel_id,user_id)
     SELECT c.community_id,c.id,m.user_id FROM community_channels c JOIN community_members m ON m.community_id=c.community_id
     WHERE c.community_id=$1 AND c.id=$2 AND m.user_id=$3 ON CONFLICT DO NOTHING`, cid, channel, user)
			if err == nil && tag.RowsAffected() == 0 {
				var exists bool
				err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM community_interests WHERE community_id=$1 AND channel_id=$2 AND user_id=$3)`, cid, channel, user).Scan(&exists)
				if err == nil && !exists {
					writeError(w, 404, "not_found", "Канал недоступен")
					return
				}
			}
		} else {
			_, err = pool.Exec(ctx, "DELETE FROM community_interests WHERE community_id=$1 AND channel_id=$2 AND user_id=$3", cid, channel, user)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	w.WriteHeader(http.StatusNoContent)
}
