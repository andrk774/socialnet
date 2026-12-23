package httpapi

import (
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"net/http"
	"slices"
	"socialnet/internal/store"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleStaffCatalog(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]any{"items": store.StaffPermissionCatalog, "templates": map[string][]string{"moderator": store.StaffTemplate("moderator"), "support": store.StaffTemplate("support"), "translator": store.StaffTemplate("translator")}})
}

func (s *Server) handleStaffAccess(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	ctx := r.Context()
	actor := viewerFrom(ctx)
	if r.Method == http.MethodGet {
		var revision int64
		keys := []string{}
		err := s.store.Pool().QueryRow(ctx, `SELECT COALESCE(a.permissions,'{}'),COALESCE(a.revision,0) FROM users u LEFT JOIN staff_access a ON a.user_id=u.id WHERE u.id=$1 AND u.system_identity IS NULL`, id).Scan(&keys, &revision)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "Пользователь не найден")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"user_id": id, "permissions": keys, "revision": revision})
		return
	}
	var req struct {
		Permissions []string `json:"permissions"`
		Revision    int64    `json:"revision"`
		Reason      string   `json:"reason"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	if !store.ValidStaffPermissions(req.Permissions) || utf8.RuneCountInString(req.Reason) < 10 || utf8.RuneCountInString(req.Reason) > 1000 {
		writeError(w, 422, "validation", "Укажите известные полномочия без повторов и основание (10–1000 символов)")
		return
	}
	if id == actor.ID {
		writeError(w, 403, "self_grant", "Собственные полномочия изменяет другой ответственный сотрудник")
		return
	}
	if req.Permissions == nil {
		req.Permissions = []string{}
	}
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(83019245)`); err != nil {
		s.internalError(w, r, err)
		return
	}
	var authorized bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM staff_access a JOIN users u ON u.id=a.user_id WHERE a.user_id=$1 AND 'access.manage'=ANY(a.permissions) AND u.banned_at IS NULL)`, actor.ID).Scan(&authorized); err != nil {
		s.internalError(w, r, err)
		return
	}
	if !authorized {
		writeError(w, 403, "forbidden", "Полномочия изменились. Обновите страницу")
		return
	}
	var valid bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND system_identity IS NULL AND banned_at IS NULL)`, id).Scan(&valid); err != nil {
		s.internalError(w, r, err)
		return
	}
	if !valid {
		writeError(w, 404, "not_found", "Активный пользователь не найден")
		return
	}
	var previous []string
	var revision int64
	err = tx.QueryRow(ctx, `SELECT permissions,revision FROM staff_access WHERE user_id=$1 FOR UPDATE`, id).Scan(&previous, &revision)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		s.internalError(w, r, err)
		return
	}
	if revision != req.Revision {
		writeError(w, 409, "revision_conflict", "Права уже изменены другим сотрудником. Перечитайте карточку")
		return
	}
	if slices.Contains(previous, "access.manage") && !slices.Contains(req.Permissions, "access.manage") {
		var others int
		if err = tx.QueryRow(ctx, `SELECT count(*) FROM staff_access a JOIN users u ON u.id=a.user_id WHERE a.user_id<>$1 AND 'access.manage'=ANY(a.permissions) AND u.banned_at IS NULL`, id).Scan(&others); err != nil {
			s.internalError(w, r, err)
			return
		}
		if others == 0 {
			writeError(w, 409, "last_manager", "Нельзя удалить последнего ответственного за доступ")
			return
		}
	}
	if _, err = tx.Exec(ctx, `INSERT INTO staff_access(user_id,permissions,updated_by) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET permissions=excluded.permissions,updated_by=excluded.updated_by,revision=staff_access.revision+1,updated_at=now()`, id, req.Permissions, actor.ID); err != nil {
		s.internalError(w, r, err)
		return
	}
	details, _ := json.Marshal(map[string]any{"previous": previous, "permissions": req.Permissions, "reason": req.Reason})
	if _, err = tx.Exec(ctx, `UPDATE staff_access_reviews SET revoked_at=now() WHERE actor_id=$1 AND revoked_at IS NULL AND (NOT ('private.'||scope||'.read'=ANY($2::text[])) OR (scope IN ('search','logins','videos','music') AND NOT ('users.read'=ANY($2::text[]))))`, id, req.Permissions); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = s.store.AppendAuditTx(ctx, tx, store.AuditEntry{ActorID: actor.ID, ActorRole: actor.Role, Action: "staff.permissions.change", Target: r.URL.Path, Details: details, Status: 200, IP: clientIP(r), UserAgent: r.UserAgent()}); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"user_id": id, "permissions": req.Permissions, "revision": revision + 1})
}
