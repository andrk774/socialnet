package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/media"
	"socialnet/internal/store"
)

type staffReview struct {
	ID        string    `json:"id"`
	SubjectID int64     `json:"subject_id"`
	Scope     string    `json:"scope"`
	Reason    string    `json:"reason"`
	ExpiresAt time.Time `json:"expires_at"`
}

// A review is bound to an authenticated employee, one subject and one scope.
// It is not a bearer token and never changes ordinary resource membership.
func (s *Server) handleCreateStaffReview(w http.ResponseWriter, r *http.Request) {
	var req struct {
		SubjectID int64  `json:"subject_id"`
		Scope     string `json:"scope"`
		Reason    string `json:"reason"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	if req.SubjectID <= 0 || !reviewScope(req.Scope) || utf8.RuneCountInString(req.Reason) < 10 || utf8.RuneCountInString(req.Reason) > 1000 {
		writeError(w, 422, "validation", "Выберите пользователя, раздел и укажите основание (10–1000 символов)")
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if !s.lockPrivatePermission(w, r, tx, req.Scope) {
		return
	}
	var found bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND system_identity IS NULL AND deleted_at IS NULL)`, req.SubjectID).Scan(&found); err != nil {
		s.internalError(w, r, err)
		return
	}
	if !found {
		writeError(w, 404, "not_found", "Пользователь не найден")
		return
	}
	review := staffReview{SubjectID: req.SubjectID, Scope: req.Scope, Reason: req.Reason}
	until, ok := s.activityPermission(w, r, tx, review)
	if !ok {
		return
	}
	if err = tx.QueryRow(r.Context(), `INSERT INTO staff_access_reviews(actor_id,subject_id,scope,reason,expires_at)
 VALUES($1,$2,$3,$4,least(now()+interval '30 minutes',$5::timestamptz))
 RETURNING id::text,expires_at`, userIDFrom(r.Context()), req.SubjectID, req.Scope, req.Reason, until).Scan(&review.ID, &review.ExpiresAt); err != nil {
		s.internalError(w, r, err)
		return
	}
	if !s.commitPrivateAudit(w, r, tx, "staff.private.open", review, map[string]any{}, 201) {
		return
	}
	writeJSON(w, 201, review)
}

func (s *Server) lockPrivatePermission(w http.ResponseWriter, r *http.Request, tx pgx.Tx, scope string) bool {
	var id int64
	// Serialize with grant revocation. Recheck the account inside the transaction.
	err := tx.QueryRow(r.Context(), `SELECT a.user_id FROM staff_access a JOIN users u ON u.id=a.user_id WHERE a.user_id=$1 AND $2=ANY(a.permissions) AND u.banned_at IS NULL AND u.deleted_at IS NULL
 AND ($3 IN ('messages','photos') OR (u.role='admin' AND 'users.read'=ANY(a.permissions)))
 FOR SHARE OF a,u`, userIDFrom(r.Context()), "private."+scope+".read", scope).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) || viewerFrom(r.Context()).API {
		writeError(w, 403, "permission_denied", "Нет отдельного разрешения на этот раздел приватных данных")
		return false
	}
	if err != nil {
		s.internalError(w, r, err)
		return false
	}
	return true
}

func (s *Server) beginPrivateRead(w http.ResponseWriter, r *http.Request, scope string) (pgx.Tx, staffReview, bool) {
	review := staffReview{ID: chi.URLParam(r, "review")}
	if !validUUID(review.ID) {
		writeError(w, 404, "not_found", "Просмотр не найден")
		return nil, review, false
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return nil, review, false
	}
	if !s.lockPrivatePermission(w, r, tx, scope) {
		_ = tx.Rollback(r.Context())
		return nil, review, false
	}
	err = tx.QueryRow(r.Context(), `SELECT subject_id,scope,reason,expires_at FROM staff_access_reviews WHERE id=$1 AND actor_id=$2 AND scope=$3 AND revoked_at IS NULL AND expires_at>now()
 AND EXISTS (SELECT 1 FROM users WHERE id=staff_access_reviews.subject_id AND deleted_at IS NULL AND system_identity IS NULL) FOR SHARE`, review.ID, userIDFrom(r.Context()), scope).Scan(&review.SubjectID, &review.Scope, &review.Reason, &review.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		_ = tx.Rollback(r.Context())
		writeError(w, 404, "review_unavailable", "Просмотр закрыт, истёк или недоступен")
		return nil, review, false
	}
	if err != nil {
		_ = tx.Rollback(r.Context())
		s.internalError(w, r, err)
		return nil, review, false
	}
	if _, ok := s.activityPermission(w, r, tx, review); !ok {
		_ = tx.Rollback(r.Context())
		return nil, review, false
	}
	return tx, review, true
}

func (s *Server) commitPrivateAudit(w http.ResponseWriter, r *http.Request, tx pgx.Tx, action string, review staffReview, details map[string]any, status int) bool {
	details["review_id"] = review.ID
	details["subject_id"] = review.SubjectID
	details["scope"] = review.Scope
	details["reason"] = review.Reason
	raw, _ := json.Marshal(details)
	v := viewerFrom(r.Context())
	err := s.store.AppendAuditTx(r.Context(), tx, store.AuditEntry{ActorID: v.ID, ActorRole: v.Role, Action: action, Target: r.URL.Path, Details: raw, Status: status, IP: clientIP(r), UserAgent: r.UserAgent(), RequestID: middleware.GetReqID(r.Context())})
	if err == nil {
		err = tx.Commit(r.Context())
	}
	if err != nil {
		s.internalError(w, r, err)
		return false
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	return true
}

func (s *Server) handleCloseStaffReview(w http.ResponseWriter, r *http.Request) {
	review := staffReview{ID: chi.URLParam(r, "review")}
	if !validUUID(review.ID) {
		writeError(w, 404, "not_found", "Просмотр не найден")
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	err = tx.QueryRow(r.Context(), `UPDATE staff_access_reviews SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1 AND actor_id=$2 RETURNING subject_id,scope,reason,expires_at`, review.ID, userIDFrom(r.Context())).Scan(&review.SubjectID, &review.Scope, &review.Reason, &review.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Просмотр не найден")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if s.commitPrivateAudit(w, r, tx, "staff.private.close", review, map[string]any{}, 204) {
		w.WriteHeader(204)
	}
}

func (s *Server) handleStaffConversations(w http.ResponseWriter, r *http.Request) {
	tx, review, ok := s.beginPrivateRead(w, r, "messages")
	if !ok {
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	pg := pageParams(r)
	if pg.Before <= 0 {
		pg.Before = 1<<63 - 1
	}
	rows, err := tx.Query(r.Context(), `SELECT c.id,c.kind,c.title,ARRAY(SELECT user_id FROM conversation_state WHERE conversation_id=c.id ORDER BY user_id) FROM conversations c JOIN conversation_state cs ON cs.conversation_id=c.id WHERE cs.user_id=$1 AND c.id<$2 ORDER BY c.id DESC LIMIT $3`, review.SubjectID, pg.Before, pg.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	type conversation struct {
		ID      int64   `json:"id"`
		Kind    string  `json:"kind"`
		Title   string  `json:"title"`
		Members []int64 `json:"members"`
	}
	items := []conversation{}
	ids := []int64{}
	for rows.Next() {
		var item conversation
		if err = rows.Scan(&item.ID, &item.Kind, &item.Title, &item.Members); err != nil {
			break
		}
		items = append(items, item)
		ids = append(ids, item.ID)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if s.commitPrivateAudit(w, r, tx, "staff.private.conversations", review, map[string]any{"ids": ids}, 200) {
		writeJSON(w, 200, list(items, pg.Limit, func(c conversation) int64 { return c.ID }))
	}
}

func (s *Server) handleStaffMessages(w http.ResponseWriter, r *http.Request) {
	convID, ok := pathID(w, r, "conversation")
	if !ok {
		return
	}
	tx, review, ok := s.beginPrivateRead(w, r, "messages")
	if !ok {
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var member bool
	if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM conversation_state WHERE conversation_id=$1 AND user_id=$2)`, convID, review.SubjectID).Scan(&member); err != nil {
		s.internalError(w, r, err)
		return
	}
	if !member {
		writeError(w, 404, "not_found", "Диалог не найден в выбранном просмотре")
		return
	}
	pg := pageParams(r)
	if pg.Before <= 0 {
		pg.Before = 1<<63 - 1
	}
	rows, err := tx.Query(r.Context(), `SELECT m.id,m.sender_id,CASE WHEN m.ciphertext IS NULL THEN m.body ELSE '' END,m.ciphertext IS NOT NULL,m.created_at,(SELECT count(*) FROM message_attachments WHERE message_id=m.id) FROM messages m WHERE m.conversation_id=$1 AND m.id<$2 AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT $3`, convID, pg.Before, pg.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	type message struct {
		ID          int64     `json:"id"`
		SenderID    int64     `json:"sender_id"`
		Body        string    `json:"body"`
		Encrypted   bool      `json:"encrypted"`
		CreatedAt   time.Time `json:"created_at"`
		Attachments int       `json:"attachment_count"`
	}
	items := []message{}
	ids := []int64{}
	for rows.Next() {
		var m message
		if err = rows.Scan(&m.ID, &m.SenderID, &m.Body, &m.Encrypted, &m.CreatedAt, &m.Attachments); err != nil {
			break
		}
		items = append(items, m)
		ids = append(ids, m.ID)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if s.commitPrivateAudit(w, r, tx, "staff.private.messages", review, map[string]any{"conversation_id": convID, "ids": ids}, 200) {
		writeJSON(w, 200, list(items, pg.Limit, func(m message) int64 { return m.ID }))
	}
}

func (s *Server) handleStaffPhotos(w http.ResponseWriter, r *http.Request) {
	tx, review, ok := s.beginPrivateRead(w, r, "photos")
	if !ok {
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	cursor := r.URL.Query().Get("before")
	if cursor != "" && !validUUID(cursor) {
		writeError(w, 422, "validation", "Неверный курсор")
		return
	}
	rows, err := tx.Query(r.Context(), `SELECT id::text,mime,width,height,created_at,upload_purpose FROM media WHERE owner_id=$1 AND ($2='' OR id<NULLIF($2,'')::uuid) ORDER BY id DESC LIMIT 50`, review.SubjectID, cursor)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	type photo struct {
		ID        string    `json:"id"`
		Mime      string    `json:"mime"`
		Width     int       `json:"width"`
		Height    int       `json:"height"`
		CreatedAt time.Time `json:"created_at"`
		Purpose   string    `json:"purpose"`
	}
	items := []photo{}
	ids := []string{}
	for rows.Next() {
		var p photo
		if err = rows.Scan(&p.ID, &p.Mime, &p.Width, &p.Height, &p.CreatedAt, &p.Purpose); err != nil {
			break
		}
		items = append(items, p)
		ids = append(ids, p.ID)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var next *string
	if len(items) == 50 {
		next = &items[len(items)-1].ID
	}
	if s.commitPrivateAudit(w, r, tx, "staff.private.photos", review, map[string]any{"ids": ids}, 200) {
		writeJSON(w, 200, map[string]any{"items": items, "next_cursor": next})
	}
}

func (s *Server) handleStaffPhoto(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "media")
	if !validUUID(id) {
		writeError(w, 404, "not_found", "Фото не найдено")
		return
	}
	tx, review, ok := s.beginPrivateRead(w, r, "photos")
	if !ok {
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var mime string
	err := tx.QueryRow(r.Context(), `SELECT mime FROM media WHERE id=$1 AND owner_id=$2`, id, review.SubjectID).Scan(&mime)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Фото не найдено")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	f, mod, err := s.files.Open(id, "full")
	if errors.Is(err, media.ErrNotFound) {
		writeError(w, 404, "not_found", "Фото не найдено")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = f.Close() }()
	if !s.commitPrivateAudit(w, r, tx, "staff.private.photo", review, map[string]any{"media_id": id}, 200) {
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", "inline")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	http.ServeContent(w, r, strconv.FormatInt(review.SubjectID, 10), mod, f)
}
