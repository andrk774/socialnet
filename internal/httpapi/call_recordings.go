package httpapi

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// Every list, upload and download checks current conversation membership.
// A copied URL is not a grant. Recordings never enter the public video library.
func (s *Server) callRecordingAccess(ctx context.Context, room string, user int64) (int64, time.Time, error) {
	var owner int64
	var expires time.Time
	err := s.store.Pool().QueryRow(ctx, `SELECT r.owner_id,r.expires_at FROM call_rooms r
 JOIN conversation_state cs ON cs.conversation_id=r.conversation_id AND cs.user_id=$2
 JOIN users u ON u.id=cs.user_id AND u.banned_at IS NULL
 WHERE r.id=$1 AND r.expires_at>now() AND NOT EXISTS (
 SELECT 1 FROM conversations c JOIN blocks b ON
 (b.blocker_id=c.user_a AND b.blocked_id=c.user_b) OR (b.blocker_id=c.user_b AND b.blocked_id=c.user_a)
 WHERE c.id=r.conversation_id AND c.kind='direct')`, room, user).Scan(&owner, &expires)
	return owner, expires, err
}

func recordingMIME(head []byte) string {
	if len(head) >= 4 && bytes.Equal(head[:4], []byte{0x1a, 0x45, 0xdf, 0xa3}) && bytes.Contains(head, []byte("webm")) {
		return "video/webm"
	}
	if len(head) >= 12 && string(head[4:8]) == "ftyp" {
		return "video/mp4"
	}
	return ""
}

func (s *Server) handleCallRecordings(w http.ResponseWriter, r *http.Request) {
	v := viewerFrom(r.Context())
	room, id := strings.ToLower(chi.URLParam(r, "rid")), strings.ToLower(chi.URLParam(r, "recording"))
	w.Header().Set("Cache-Control", "private, no-store")
	if v.API || v.SID == "" || !validUUID(room) || (id != "" && !validUUID(id)) {
		writeError(w, 404, "not_found", "Запись недоступна")
		return
	}
	owner, _, err := s.callRecordingAccess(r.Context(), room, v.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Запись недоступна")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.Method == "GET" && id == "" {
		rows, err := s.store.Pool().Query(r.Context(), `SELECT id::text,size,mime,created_at FROM call_recordings WHERE room_id=$1 AND expires_at>now() ORDER BY created_at`, room)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		items := []map[string]any{}
		for rows.Next() {
			var rid, mime string
			var size int64
			var at time.Time
			if err = rows.Scan(&rid, &size, &mime, &at); err != nil {
				s.internalError(w, r, err)
				return
			}
			items = append(items, map[string]any{"id": rid, "size": size, "mime": mime, "created_at": at})
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": items})
		return
	}
	if r.Method == "GET" {
		var mime string
		err = s.store.Pool().QueryRow(r.Context(), `SELECT mime FROM call_recordings WHERE id=$1 AND room_id=$2 AND expires_at>now()`, id, room).Scan(&mime)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "Запись недоступна")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		ext := "webm"
		if mime == "video/mp4" {
			ext = "mp4"
		}
		w.Header().Set("Content-Disposition", contentDisposition("socialnet-call-"+id+"."+ext))
		w.Header().Set("X-Content-Type-Options", "nosniff")
		s.serveAVFile(w, r, "recordings", id, "file.bin", mime)
		return
	}
	if owner != v.ID {
		writeError(w, 403, "forbidden", "Запись сохраняет организатор")
		return
	}
	if !s.uploadLimiter.allow("call-recording:" + room) {
		writeError(w, 429, "rate_limited", "Попробуйте позже")
		return
	}
	up, ok := s.receiveUpload(w, r, 256<<20)
	if !ok {
		return
	}
	defer up.cleanup()
	f, err := os.Open(up.Path)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	head := make([]byte, 4096)
	n, _ := io.ReadFull(f, head)
	_ = f.Close()
	mime := recordingMIME(head[:n])
	if mime == "" {
		writeError(w, 415, "unsupported_type", "Нужна запись WebM или MP4")
		return
	}
	if blocked, err := s.store.IsBlocked(r.Context(), up.SHA); err != nil {
		s.internalError(w, r, err)
		return
	} else if blocked {
		writeError(w, 422, "blocked_content", "Файл недоступен")
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, err = tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "call-recording:"+id); err != nil {
		s.internalError(w, r, err)
		return
	}
	// Serialize repeated uploads by ID. Do not lock signaling while uploading to S3.
	var expires time.Time
	err = tx.QueryRow(r.Context(), `SELECT expires_at FROM call_rooms WHERE id=$1 AND expires_at>now()`, room).Scan(&expires)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Ссылка истекла")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if _, _, err = s.callRecordingAccess(r.Context(), room, v.ID); err != nil {
		writeError(w, 404, "not_found", "Запись недоступна")
		return
	}
	var previous []byte
	var previousRoom string
	err = tx.QueryRow(r.Context(), `SELECT sha256,room_id::text FROM call_recordings WHERE id=$1`, id).Scan(&previous, &previousRoom)
	if err == nil {
		if previousRoom != room || !bytes.Equal(previous, up.SHA) {
			writeError(w, 409, "conflict", "Идентификатор уже использован")
			return
		}
		writeJSON(w, 200, map[string]string{"id": id})
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		s.internalError(w, r, err)
		return
	}
	var count int
	var used int64
	if err = tx.QueryRow(r.Context(), `SELECT count(*),coalesce(sum(size),0) FROM call_recordings WHERE room_id=$1`, room).Scan(&count, &used); err != nil {
		s.internalError(w, r, err)
		return
	}
	if count >= 8 || used+up.Size > 512<<20 {
		writeError(w, 413, "quota", "На комнату: до 8 записей и 512 МБ")
		return
	}
	dir, err := s.avStore.Dir("recordings", id)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	dst, err := s.avStore.Path("recordings", id, "file.bin")
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	// #nosec G703 -- Store.Dir validates kind and UUID and confines the directory to the media root; errors checked above.
	if err = os.MkdirAll(dir, 0750); err != nil {
		s.internalError(w, r, err)
		return
	}
	committed := false
	defer func() {
		if !committed {
			_ = s.avStore.Delete("recordings", id)
		}
	}()
	// #nosec G703 -- source is a server-created upload temp file; destination is validated by Store.Path with fixed file.bin.
	if err = os.Rename(up.Path, dst); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = s.avStore.Commit(r.Context(), "recordings", id); err != nil {
		s.internalError(w, r, err)
		return
	}
	// Storage can take time. Recheck expiry, membership and quota under a short lock.
	err = tx.QueryRow(r.Context(), `SELECT expires_at FROM call_rooms WHERE id=$1 AND expires_at>now() FOR UPDATE`, room).Scan(&expires)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Ссылка истекла")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if _, _, err = s.callRecordingAccess(r.Context(), room, v.ID); err != nil {
		writeError(w, 404, "not_found", "Запись недоступна")
		return
	}
	if err = tx.QueryRow(r.Context(), `SELECT count(*),coalesce(sum(size),0) FROM call_recordings WHERE room_id=$1`, room).Scan(&count, &used); err != nil {
		s.internalError(w, r, err)
		return
	}
	if count >= 8 || used+up.Size > 512<<20 {
		writeError(w, 413, "quota", "На комнату: до 8 записей и 512 МБ")
		return
	}
	_, err = tx.Exec(r.Context(), `INSERT INTO call_recordings(id,room_id,owner_id,size,mime,sha256,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)`, id, room, v.ID, up.Size, mime, up.SHA, expires)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		s.internalError(w, r, err)
		return
	}
	committed = true
	writeJSON(w, 201, map[string]string{"id": id})
}
