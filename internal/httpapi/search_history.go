package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// Only explicit submissions from the global search form can be saved.
// GET /search, autocomplete, message searches and app tokens never write history.
func (s *Server) handleSearchHistory(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if viewerFrom(r.Context()).API {
		writeError(w, 403, "permission_denied", "User session required")
		return
	}
	ctx, uid := r.Context(), userIDFrom(r.Context())
	pool := s.store.Pool()
	switch r.Method {
	case http.MethodGet:
		items, err := readSearchHistory(ctx, pool, uid)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"items": items})
	case http.MethodDelete:
		// Clear only the current account's entries. Keep the opt-in preference.
		if _, err := pool.Exec(ctx, "DELETE FROM search_history WHERE user_id=$1", uid); err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case http.MethodPut:
		var req struct {
			Enabled *bool `json:"enabled"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Enabled == nil {
			writeError(w, 422, "validation", "enabled required")
			return
		}
		stmt := `DELETE FROM search_history_preferences WHERE user_id=$1`
		if *req.Enabled {
			stmt = `INSERT INTO search_history_preferences(user_id) VALUES ($1) ON CONFLICT DO NOTHING`
		}
		if _, err := pool.Exec(ctx, stmt, uid); err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
	case http.MethodPost:
		var req struct {
			Query string `json:"query"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		q := strings.TrimSpace(req.Query)
		if n := utf8.RuneCountInString(q); n < 2 || n > 64 || strings.IndexFunc(q, unicode.IsControl) >= 0 {
			writeError(w, 422, "validation", "query must be 2-64 printable characters")
			return
		}
		tx, err := pool.Begin(ctx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		// Serialize with opt-out and concurrent submissions from other devices.
		var owner int64
		err = tx.QueryRow(ctx, `SELECT user_id FROM search_history_preferences WHERE user_id=$1 FOR UPDATE`, uid).Scan(&owner)
		if errors.Is(err, pgx.ErrNoRows) {
			w.WriteHeader(204)
			return
		}
		if err == nil {
			_, err = tx.Exec(ctx, `INSERT INTO search_history(user_id,query) VALUES ($1,$2)`, owner, q)
		}
		if err == nil {
			_, err = tx.Exec(ctx, `DELETE FROM search_history WHERE user_id=$1 AND id IN
       (SELECT id FROM search_history WHERE user_id=$1 ORDER BY id DESC OFFSET 100)`, owner)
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
}

type searchHistoryItem struct {
	Query     string    `json:"query"`
	CreatedAt time.Time `json:"created_at"`
}

func readSearchHistory(ctx context.Context, db interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, uid int64) ([]searchHistoryItem, error) {
	rows, err := db.Query(ctx, `SELECT query,created_at FROM search_history WHERE user_id=$1
 AND created_at>now()-interval '30 days' ORDER BY id DESC LIMIT 100`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []searchHistoryItem{}
	for rows.Next() {
		var item searchHistoryItem
		if err := rows.Scan(&item.Query, &item.CreatedAt); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Server) handleStaffSearchHistory(w http.ResponseWriter, r *http.Request) {
	tx, review, ok := s.beginPrivateRead(w, r, "search")
	if !ok {
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	items, err := readSearchHistory(r.Context(), tx, review.SubjectID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !s.commitPrivateAudit(w, r, tx, "staff.private.search", review, map[string]any{"count": len(items)}, 200) {
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

// Global, fixed window. Never read the query text or slice the report by account.
// Suppress small groups and return lower bounds rounded down to five.
func (s *Server) handleSearchStatistics(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	v := viewerFrom(r.Context())
	if v.Role != "admin" || !v.Can("users.read") {
		writeError(w, 403, "forbidden", "Недостаточно полномочий для статистики")
		return
	}
	if r.URL.RawQuery != "" {
		writeError(w, 400, "bad_filter", "Доступна только общая статистика")
		return
	}
	var accounts, requests int64
	err := s.store.Pool().QueryRow(r.Context(), `
       SELECT count(DISTINCT user_id)/5*5, count(*)/5*5
       FROM search_history WHERE created_at>now()-interval '30 days' AND created_at<=now()
    `).Scan(&accounts, &requests)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if accounts < 5 {
		requests = 0
	}
	writeJSON(w, 200, map[string]any{"suppressed": accounts < 5, "accounts_min": accounts, "searches_min": requests})
}
