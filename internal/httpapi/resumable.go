package httpapi

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"strconv"
	"strings"
)

const uploadChunkSize = 524288

// Finalization holds a row lock while the existing upload pipeline stores the
// video using another connection. Bound concurrency before taking that lock.
var resumableFinalizations = make(chan struct{}, 2)

type capturedUpload struct {
	header http.Header
	body   bytes.Buffer
	status int
}

func (c *capturedUpload) Header() http.Header { return c.header }
func (c *capturedUpload) WriteHeader(n int)   { c.status = n }
func (c *capturedUpload) Write(b []byte) (int, error) {
	if c.status == 0 {
		c.status = 200
	}
	return c.body.Write(b)
}
func (s *Server) handleResumable(w http.ResponseWriter, r *http.Request) {
	var options struct {
		AutoCaptions *bool `json:"auto_captions"`
	}
	if strings.HasSuffix(r.URL.Path, "/complete") {
		if r.ContentLength != 0 && !decodeJSON(w, r, &options) {
			return
		}
		select {
		case resumableFinalizations <- struct{}{}:
			defer func() { <-resumableFinalizations }()
		default:
			writeError(w, 429, "busy", "upload finalization busy; retry shortly")
			return
		}
	}
	ctx := r.Context()
	pool := s.store.Pool()
	me := userIDFrom(ctx)
	if chi.URLParam(r, "upload") == "" {
		var req struct {
			Name  string `json:"name"`
			Title string `json:"title"`
			Size  int64  `json:"size"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Size <= 0 || req.Size > maxVideoBytes || len(req.Name) > 255 || len([]rune(req.Title)) > 200 {
			writeError(w, 422, "invalid_upload", "invalid file metadata")
			return
		}
		tx, err := pool.Begin(ctx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		if _, err = tx.Exec(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, me); err != nil {
			s.internalError(w, r, err)
			return
		}
		if _, err = tx.Exec(ctx, `DELETE FROM resumable_uploads WHERE owner_id=$1 AND expires_at<now()`, me); err != nil {
			s.internalError(w, r, err)
			return
		}
		var n int
		if err = tx.QueryRow(ctx, `SELECT count(*) FROM resumable_uploads WHERE owner_id=$1 AND response IS NULL`, me).Scan(&n); err != nil {
			s.internalError(w, r, err)
			return
		}
		if n >= 4 {
			writeError(w, 422, "upload_limit", "finish or cancel existing uploads")
			return
		}
		var id int64
		err = tx.QueryRow(ctx, `INSERT INTO resumable_uploads(owner_id,name,title,size_bytes) VALUES($1,$2,$3,$4) RETURNING id`, me, req.Name, req.Title, req.Size).Scan(&id)
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 201, map[string]any{"id": id, "chunk_size": uploadChunkSize})
		return
	}
	id, ok := pathID(w, r, "upload")
	if !ok {
		return
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var name, title string
	var size int64
	var response []byte
	err = tx.QueryRow(ctx, `SELECT name,title,size_bytes,response FROM resumable_uploads WHERE id=$1 AND owner_id=$2 AND expires_at>now() FOR UPDATE`, id, me).Scan(&name, &title, &size, &response)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "upload expired or not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.Method == "DELETE" {
		_, err = tx.Exec(ctx, `DELETE FROM resumable_uploads WHERE id=$1`, id)
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
		return
	}
	if r.Method == "GET" {
		rows, e := tx.Query(ctx, `SELECT part,data FROM resumable_chunks WHERE upload_id=$1 ORDER BY part`, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		parts := []map[string]any{}
		for rows.Next() {
			var p int
			var data []byte
			if e = rows.Scan(&p, &data); e != nil {
				break
			}
			hash := sha256.Sum256(data)
			parts = append(parts, map[string]any{"part": p, "sha256": hex.EncodeToString(hash[:])})
		}
		rows.Close()
		if e == nil {
			e = rows.Err()
		}
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		writeJSON(w, 200, map[string]any{"id": id, "size": size, "parts": parts, "chunk_size": uploadChunkSize, "complete": len(response) > 0})
		return
	}
	if strings.HasSuffix(r.URL.Path, "/complete") {
		if len(response) > 0 {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(202)
			_, _ = w.Write(response)
			return
		}
		rows, e := tx.Query(ctx, `SELECT part,data FROM resumable_chunks WHERE upload_id=$1 ORDER BY part`, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		tmp, e := os.CreateTemp("", "socialnet-complete-*.multipart")
		if e != nil {
			rows.Close()
			s.internalError(w, r, e)
			return
		}
		defer func() { _ = os.Remove(tmp.Name()) }()
		defer func() { _ = tmp.Close() }()
		writer := multipart.NewWriter(tmp)
		e = writer.WriteField("title", title)
		if e == nil && options.AutoCaptions != nil && !*options.AutoCaptions {
			e = writer.WriteField("auto_captions", "false")
		}
		var file io.Writer
		if e == nil {
			file, e = writer.CreateFormFile("file", name)
		}
		expected := 0
		var written int64
		for e == nil && rows.Next() {
			var part int
			var data []byte
			if e = rows.Scan(&part, &data); e != nil {
				break
			}
			if part != expected {
				e = errors.New("missing chunks")
				break
			}
			expected++
			var n int
			n, e = file.Write(data)
			written += int64(n)
		}
		rows.Close()
		if e == nil {
			e = rows.Err()
		}
		if e != nil || written != size {
			writeError(w, 409, "incomplete", "upload is incomplete")
			return
		}
		if e = writer.Close(); e != nil {
			s.internalError(w, r, e)
			return
		}
		if _, e = tmp.Seek(0, 0); e != nil {
			s.internalError(w, r, e)
			return
		}
		clone := r.Clone(ctx)
		clone.Header = r.Header.Clone()
		clone.Header.Set("Content-Type", writer.FormDataContentType())
		clone.Body = io.NopCloser(tmp)
		capture := &capturedUpload{header: make(http.Header)}
		s.handleUploadVideo(capture, clone)
		if capture.status >= 200 && capture.status < 300 {
			_, err = tx.Exec(ctx, `UPDATE resumable_uploads SET response=$2::jsonb WHERE id=$1`, id, capture.body.Bytes())
			if err == nil {
				_, err = tx.Exec(ctx, `DELETE FROM resumable_chunks WHERE upload_id=$1`, id)
			}
			if err == nil {
				err = tx.Commit(ctx)
			}
			if err != nil {
				s.internalError(w, r, err)
				return
			}
		}
		for key, values := range capture.header {
			w.Header()[key] = values
		}
		w.WriteHeader(capture.status)
		_, _ = w.Write(capture.body.Bytes())
		return
	}
	if len(response) > 0 {
		writeError(w, 409, "complete", "upload already completed")
		return
	}
	part, e := strconv.Atoi(chi.URLParam(r, "part"))
	if e != nil || part < 0 || int64(part)*uploadChunkSize >= size {
		writeError(w, 422, "invalid_part", "invalid chunk")
		return
	}
	var req struct {
		Data []byte `json:"data"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	expected := min(int64(uploadChunkSize), size-int64(part)*uploadChunkSize)
	if int64(len(req.Data)) != expected {
		writeError(w, 422, "invalid_chunk_size", "incorrect chunk size")
		return
	}
	_, err = tx.Exec(ctx, `INSERT INTO resumable_chunks(upload_id,part,data) VALUES($1,$2,$3) ON CONFLICT(upload_id,part) DO UPDATE SET data=$3`, id, part, req.Data)
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}
