package httpapi

import (
	"net/http"
	"strconv"
	"strings"
)

type accountLabel struct {
	Verified bool   `json:"verified"`
	ID       int64  `json:"id"`
	Kind     string `json:"kind"`
	IsBot    bool   `json:"is_bot"`
}

// Bounded batch lookup: public marks only, never roles, email or private profile data.
func (s *Server) handleAccountLabels(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(r.URL.Query().Get("ids"), ",")
	if len(parts) > 100 {
		writeError(w, 422, "validation", "Не более 100 аккаунтов")
		return
	}
	ids := make([]int64, 0, len(parts))
	for _, part := range parts {
		id, e := strconv.ParseInt(part, 10, 64)
		if e != nil || id <= 0 {
			writeError(w, 422, "validation", "Некорректный аккаунт")
			return
		}
		ids = append(ids, id)
	}
	rows, err := s.store.Pool().Query(r.Context(), `SELECT u.id, COALESCE(l.kind,''),(u.bot_community_id IS NOT NULL OR u.system_identity IS NOT NULL),EXISTS(SELECT 1 FROM profile_verifications v WHERE v.user_id=u.id AND v.status='approved') FROM users u LEFT JOIN account_labels l ON l.user_id=u.id WHERE u.id=ANY($1::bigint[]) AND u.deleted_at IS NULL AND u.banned_at IS NULL`, ids)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	items := []accountLabel{}
	for rows.Next() {
		var item accountLabel
		if err = rows.Scan(&item.ID, &item.Kind, &item.IsBot, &item.Verified); err != nil {
			s.internalError(w, r, err)
			return
		}
		items = append(items, item)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]any{"items": items})
}

// The admin router enforces the existing administrator authorization. This cannot grant roles.
func (s *Server) handleSetAccountLabel(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input struct {
		Kind string `json:"kind"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.Kind != "" && input.Kind != "team" && input.Kind != "service" {
		writeError(w, 422, "validation", "Выберите допустимую отметку аккаунта")
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var exists bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND system_identity IS NULL AND deleted_at IS NULL AND banned_at IS NULL)`, id).Scan(&exists); err != nil {
		s.internalError(w, r, err)
		return
	}
	if !exists {
		writeError(w, 404, "not_found", "Аккаунт недоступен")
		return
	}
	if input.Kind == "" {
		_, err = tx.Exec(r.Context(), `DELETE FROM account_labels WHERE user_id=$1`, id)
	} else {
		_, err = tx.Exec(r.Context(), `INSERT INTO account_labels(user_id,kind,assigned_by) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET kind=EXCLUDED.kind,assigned_by=EXCLUDED.assigned_by,updated_at=now()`, id, input.Kind, userIDFrom(r.Context()))
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		s.internalError(w, r, err)
		return
	}
	s.modLog(r, "account_label:"+input.Kind, "user", id, nil, "")
	w.WriteHeader(204)
}
