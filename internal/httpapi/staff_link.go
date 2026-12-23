package httpapi

import (
	"encoding/hex"
	"errors"
	"github.com/jackc/pgx/v5"
	"net/http"
)

// Match only a currently verified link under the Mango issuer. The digest
// is a routing hint, never an authorization credential.
func (s *Server) resolveStaffLink(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	var q struct {
		Link string `json:"link"`
	}
	if !decodeJSON(w, r, &q) {
		return
	}
	if _, err := hex.DecodeString(q.Link); err != nil || len(q.Link) != 64 {
		writeError(w, 422, "validation", "Неверная ссылка")
		return
	}
	ctx := r.Context()
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var uid int64
	err = tx.QueryRow(ctx, `SELECT a.user_id FROM staff_access a JOIN users u ON u.id=a.user_id
 WHERE a.user_id=$1 AND u.role='admin' AND 'users.read'=ANY(a.permissions)
 AND u.deleted_at IS NULL AND u.banned_at IS NULL AND
 ( 'private.logins.read'=ANY(a.permissions) OR 'private.search.read'=ANY(a.permissions)
 OR 'private.music.read'=ANY(a.permissions) OR 'private.videos.read'=ANY(a.permissions)) FOR SHARE OF a,u`, userIDFrom(ctx)).Scan(&uid)
	if errors.Is(err, pgx.ErrNoRows) || viewerFrom(ctx).API {
		writeError(w, 403, "forbidden", "Нет прав на просмотр активности")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var target int64
	err = tx.QueryRow(ctx, `SELECT u.id FROM users u JOIN identity_links l ON l.local_user_id=u.id
 WHERE l.issuer='https://id.mangoecosystem.ru/realms/mango-ecosystem'
 AND sha256(convert_to('mango-activity-v1:'||l.subject,'UTF8'))=decode($1,'hex')
 AND u.deleted_at IS NULL AND u.system_identity IS NULL FOR SHARE OF l,u`, q.Link).Scan(&target)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "unlinked", "Связанный аккаунт SocialNet не найден")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if s.commitPrivateAudit(w, r, tx, "staff.identity.resolve", staffReview{SubjectID: target, Scope: "identity", Reason: "Переход из панели Mango"}, map[string]any{}, 200) {
		writeJSON(w, 200, map[string]int64{"id": target})
	}
}
