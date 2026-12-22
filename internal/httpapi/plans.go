package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// sharedAlbum holds the album row lock and has already checked current membership.
// Album changes, including revocation, and plan mutations serialize on that row.
func (s *Server) albumPlan(w http.ResponseWriter, r *http.Request, tx pgx.Tx, album, owner, me int64) {
	ctx := r.Context()
	var v struct {
		ID       int64      `json:"id"`
		Title    string     `json:"title"`
		Action   string     `json:"action"`
		EventAt  *time.Time `json:"event_at"`
		Revision int        `json:"revision"`
		Done     bool       `json:"done"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	v.Title = strings.TrimSpace(v.Title)
	if v.Action == "add" || v.Action == "edit" {
		if v.Title == "" || utf8.RuneCountInString(v.Title) > 160 || strings.ContainsRune(v.Title, 0) || (v.EventAt != nil && (v.EventAt.Year() < 1970 || v.EventAt.Year() > 9998)) {
			writeError(w, 422, "validation", "Проверьте название и дату")
			return
		}
	}
	var id int64
	var err error
	if v.Action == "add" {
		err = tx.QueryRow(ctx, `INSERT INTO album_plans(album_id,author_id,title,event_at)
   SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM album_plans WHERE album_id=$1)<300 RETURNING id`, album, me, v.Title, v.EventAt).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 409, "limit", "До 300 записей. Удалите ненужные записи.")
			return
		}
	} else {
		var author int64
		var rev int
		var meeting bool
		err = tx.QueryRow(ctx, `SELECT author_id,revision,event_at IS NOT NULL FROM album_plans WHERE id=$1 AND album_id=$2 FOR UPDATE`, v.ID, album).Scan(&author, &rev, &meeting)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "Запись недоступна")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if me != author && me != owner && (v.Action != "check" || meeting) {
			writeError(w, 403, "forbidden", "Изменять запись может автор или владелец альбома")
			return
		}
		if v.Revision != rev {
			writeError(w, 409, "changed", "Запись изменена. Обновите список.")
			return
		}
		id = v.ID
		switch v.Action {
		case "check":
			if meeting {
				writeError(w, 422, "event", "Для встречи нет отметки о покупке")
				return
			}
			_, err = tx.Exec(ctx, `UPDATE album_plans SET done=$1,revision=revision+1 WHERE id=$2`, v.Done, id)
		case "edit":
			if (v.EventAt != nil) != meeting {
				writeError(w, 422, "kind", "Тип записи нельзя изменить")
				return
			}
			_, err = tx.Exec(ctx, `UPDATE album_plans SET title=$1,event_at=$2,revision=revision+1 WHERE id=$3`, v.Title, v.EventAt, id)
		case "remove":
			_, err = tx.Exec(ctx, `DELETE FROM album_plans WHERE id=$1`, id)
		default:
			writeError(w, 422, "action", "Выберите действие")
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
	writeJSON(w, 200, map[string]any{"id": id})
}

// One public opinion per buyer and listing. No order identifiers or customer names.
func (s *Server) marketFeedback(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	me := userIDFrom(r.Context())
	if r.Method == "GET" {
		s.discoveryJSON(w, r, `SELECT jsonb_build_object(
   'eligible',EXISTS(SELECT 1 FROM market_orders WHERE product_id=p.id AND buyer_id=$1 AND status='completed'),
   'items',COALESCE((SELECT jsonb_agg(x) FROM (
     SELECT f.author_id=$1 AS mine,f.rating,f.body,f.updated_at FROM market_feedback f JOIN users u ON u.id=f.author_id
     WHERE f.product_id=p.id AND u.deleted_at IS NULL AND u.banned_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=f.author_id AND b.blocked_id=$1) OR (b.blocker_id=$1 AND b.blocked_id=f.author_id))
     ORDER BY (f.author_id=$1) DESC,f.updated_at DESC,f.author_id LIMIT 100) x),'[]'))
    FROM market_products p JOIN users su ON su.id=p.seller_id WHERE p.id=$2 AND
    (p.seller_id=$1 OR (p.active AND su.banned_at IS NULL AND su.deleted_at IS NULL) OR EXISTS(SELECT 1 FROM market_orders o WHERE o.product_id=p.id AND o.buyer_id=$1 AND o.status='completed'))`, me, id)
		return
	}
	if r.Method == "DELETE" {
		_, err := s.store.Pool().Exec(r.Context(), `DELETE FROM market_feedback WHERE product_id=$1 AND author_id=$2`, id, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
		return
	}
	var v struct {
		Rating int    `json:"rating"`
		Body   string `json:"body"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	v.Body = strings.TrimSpace(v.Body)
	if !validText(v.Body, 1, 800) || strings.ContainsRune(v.Body, 0) || v.Rating < 1 || v.Rating > 5 {
		writeError(w, 422, "validation", "Проверьте оценку и текст отзыва")
		return
	}
	res, err := s.store.Pool().Exec(r.Context(), `INSERT INTO market_feedback(product_id,author_id,rating,body)
  SELECT $1,$2,$3,$4 WHERE EXISTS(SELECT 1 FROM market_orders WHERE product_id=$1 AND buyer_id=$2 AND status='completed')
  ON CONFLICT(product_id,author_id) DO UPDATE SET rating=excluded.rating,body=excluded.body,updated_at=now()`, id, me, v.Rating, v.Body)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if res.RowsAffected() == 0 {
		writeError(w, 403, "purchase", "Отзыв доступен после завершения заказа")
		return
	}
	w.WriteHeader(204)
}
