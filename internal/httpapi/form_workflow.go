package httpapi

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/antivirus"
)

var formUUID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

type workflowFile struct {
	Name string `json:"name"`
	Data []byte `json:"data"`
}
type workflowInput struct {
	ID      string         `json:"id"`
	Title   string         `json:"title"`
	Text    string         `json:"text"`
	Consent bool           `json:"consent"`
	Files   []workflowFile `json:"files"`
}
type workflowConfig struct {
	Owner                                    int64
	Cloud, Messenger, CloudKey, MessengerKey string
}

func formConfig() (workflowConfig, bool) {
	c := workflowConfig{Cloud: strings.TrimRight(os.Getenv("SOCIAL_FORMS_CLOUDBOX_URL"), "/"), Messenger: strings.TrimRight(os.Getenv("SOCIAL_FORMS_MESSENGER_URL"), "/"), CloudKey: os.Getenv("SOCIAL_FORMS_CLOUDBOX_KEY"), MessengerKey: os.Getenv("SOCIAL_FORMS_MESSENGER_KEY")}
	c.Owner, _ = strconv.ParseInt(os.Getenv("SOCIAL_FORMS_OWNER_ID"), 10, 64)
	valid := func(v string) bool {
		u, e := url.Parse(v)
		return e == nil && u.Host != "" && len(u.Host) <= 253 && u.User == nil && u.RawQuery == "" && u.Fragment == "" && (u.Path == "" || u.Path == "/") && (u.Scheme == "https" || u.Scheme == "http" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost"))
	}
	return c, c.Owner > 0 && len(c.CloudKey) >= 32 && len(c.MessengerKey) >= 32 && valid(c.Cloud) && valid(c.Messenger)
}
func (s *Server) formRoutes(r chi.Router) {
	r.Get("/forms", s.formList)
	r.Post("/forms/submissions", s.formSubmit)
	r.Post("/forms/submissions/{id}/retry", s.formRetry)
}
func (s *Server) formList(w http.ResponseWriter, r *http.Request) {
	c, enabled := formConfig()
	var raw []byte
	err := s.store.Pool().QueryRow(r.Context(), `SELECT jsonb_build_object('enabled',$2::boolean,'operator',$1=$3,'items',COALESCE(jsonb_agg(x ORDER BY x.created_at DESC),'[]')) FROM
 (SELECT id,title,status,attempts,last_error,created_at,CASE WHEN recipient_id=$1 THEN result ELSE NULL END AS result FROM form_submissions WHERE sender_id=$1 OR recipient_id=$1 ORDER BY created_at DESC LIMIT 100) x`, userIDFrom(r.Context()), enabled, c.Owner).Scan(&raw)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, json.RawMessage(raw))
}
func validFormText(v string, min, max int) bool {
	n := utf8.RuneCountInString(strings.TrimSpace(v))
	return n >= min && n <= max
}
func (s *Server) formSubmit(w http.ResponseWriter, r *http.Request) {
	c, enabled := formConfig()
	if !enabled {
		writeError(w, 503, "disabled", "Приём заявок ещё не настроен владельцем")
		return
	}
	var v workflowInput
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 7<<20))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&v) != nil || decoder.Decode(new(any)) != io.EOF || !formUUID.MatchString(v.ID) || !validFormText(v.Title, 1, 160) || !validFormText(v.Text, 1, 4000) || len(utf16.Encode([]rune(v.Title))) > 160 || len(utf16.Encode([]rune(v.Text))) > 4000 || !v.Consent || len(v.Files) > 5 {
		writeError(w, 422, "validation", "Проверьте заголовок, описание и согласие на отправку")
		return
	}
	total := 0
	names := map[string]bool{}
	for _, f := range v.Files {
		total += len(f.Data)
		if !validFormText(f.Name, 1, 160) || strings.ContainsAny(f.Name, "/\\\x00\r\n") || f.Name == "." || f.Name == ".." || len(f.Name) > 180 || names[f.Name] || len(f.Data) == 0 || total > 4<<20 {
			writeError(w, 422, "files", "До 5 файлов, суммарно до 4 МиБ, с разными именами")
			return
		}
		names[f.Name] = true
		if antivirusError(w, antivirus.Scan(r.Context(), bytes.NewReader(f.Data), int64(len(f.Data)))) {
			return
		}
	}
	raw, _ := json.Marshal(v)
	hash := sha256.Sum256(raw)
	digest := hex.EncodeToString(hash[:])
	uid := userIDFrom(r.Context())
	tx, e := s.store.Pool().Begin(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	// Serialize rate-limit and idempotency checks for a sender across all API instances.
	if _, e = tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock($1)`, uid+8700000000); e != nil {
		s.internalError(w, r, e)
		return
	}
	var previous string
	var sender int64
	e = tx.QueryRow(r.Context(), `SELECT sender_id,payload_hash FROM form_submissions WHERE id=$1`, v.ID).Scan(&sender, &previous)
	if e == nil {
		if sender != uid || previous != digest {
			writeError(w, 409, "conflict", "Этот номер заявки уже использован")
			return
		}
		writeJSON(w, 200, map[string]string{"id": v.ID})
		return
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		s.internalError(w, r, e)
		return
	}
	var n int
	if e = tx.QueryRow(r.Context(), `SELECT count(*) FROM form_submissions WHERE sender_id=$1 AND created_at>now()-interval '1 hour'`, uid).Scan(&n); e != nil {
		s.internalError(w, r, e)
		return
	}
	if n >= 10 {
		writeError(w, 429, "limit", "Можно отправить до 10 заявок в час")
		return
	}
	tag, e := tx.Exec(r.Context(), `INSERT INTO form_submissions(id,sender_id,recipient_id,title,payload,payload_hash) SELECT $1,$2,$3,$4,$5,$6 WHERE EXISTS(SELECT 1 FROM users WHERE id=$3 AND deleted_at IS NULL AND banned_at IS NULL)`, v.ID, uid, c.Owner, strings.TrimSpace(v.Title), string(raw), digest)
	if e == nil && tag.RowsAffected() != 1 {
		writeError(w, 503, "recipient", "Получатель заявок недоступен")
		return
	}
	if e == nil {
		e = tx.Commit(r.Context())
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	writeJSON(w, 202, map[string]string{"id": v.ID})
}
func (s *Server) formRetry(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !formUUID.MatchString(id) {
		writeError(w, 404, "missing", "Заявка не найдена")
		return
	}
	tag, e := s.store.Pool().Exec(r.Context(), `UPDATE form_submissions SET status='queued',next_attempt=now(),attempts=0,last_error='',updated_at=now() WHERE id=$1 AND (sender_id=$2 OR recipient_id=$2) AND status IN ('retry','blocked')`, id, userIDFrom(r.Context()))
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "state", "Заявка уже выполняется, завершена или недоступна")
		return
	}
	w.WriteHeader(204)
}

// RunFormsWorker survives restarts through the database queue, using the same submission ID at both destinations.
func (s *Server) RunFormsWorker(ctx context.Context) {
	timer := time.NewTicker(10 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			for i := 0; i < 20; i++ {
				worked, e := s.processForm(ctx)
				if e != nil {
					s.log.Warn("form workflow interrupted")
					break
				}
				if !worked {
					break
				}
			}
		}
	}
}

func (s *Server) processForm(ctx context.Context) (bool, error) {
	c, enabled := formConfig()
	if !enabled {
		return false, nil
	}
	ctx, cancel := context.WithTimeout(ctx, 65*time.Second)
	defer cancel()
	tx, e := s.store.Pool().Begin(ctx)
	if e != nil {
		return false, e
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id string
	var raw []byte
	var attempts int
	e = tx.QueryRow(ctx, `SELECT id,payload,attempts FROM form_submissions WHERE recipient_id=$1 AND status IN ('queued','retry') AND next_attempt<=now() ORDER BY next_attempt FOR UPDATE SKIP LOCKED LIMIT 1`, c.Owner).Scan(&id, &raw, &attempts)
	if errors.Is(e, pgx.ErrNoRows) {
		return false, nil
	}
	if e != nil {
		return false, e
	}
	var input workflowInput
	if e = json.Unmarshal(raw, &input); e != nil {
		return false, e
	}
	result, e := deliverForm(ctx, c, input)
	if e != nil {
		status := "retry"
		if attempts >= 11 {
			status = "blocked"
		}
		// Do not expose response bodies, tokens, filenames or infrastructure errors to other users.
		_, e = tx.Exec(ctx, `UPDATE form_submissions SET status=$2,attempts=attempts+1,next_attempt=now()+($3*interval '1 second'),last_error='Передача не завершена. Заявка сохранена; повторим автоматически.',updated_at=now() WHERE id=$1`, id, status, min(900, 30*(1<<min(attempts, 5))))
	} else {
		data, _ := json.Marshal(result)
		// Remove the temporary upload bytes once both destinations confirm success.
		input.Files = nil
		clean, _ := json.Marshal(input)
		_, e = tx.Exec(ctx, `UPDATE form_submissions SET status='done',attempts=attempts+1,result=$2,payload=$3,last_error='',updated_at=now() WHERE id=$1`, id, string(data), string(clean))
	}
	if e != nil {
		return false, e
	}
	return true, tx.Commit(ctx)
}
func deliverForm(ctx context.Context, c workflowConfig, v workflowInput) (map[string]string, error) {
	client := &http.Client{Timeout: 25 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	send := func(endpoint, key string, value, target any) error {
		raw, _ := json.Marshal(value)
		req, e := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(raw))
		if e != nil {
			return e
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+key)
		res, e := client.Do(req)
		if e != nil {
			return e
		}
		defer func() { _ = res.Body.Close() }()
		if res.StatusCode < 200 || res.StatusCode > 299 {
			return fmt.Errorf("destination returned HTTP %d", res.StatusCode)
		}
		return json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(target)
	}
	var cloud struct {
		Folder string `json:"folder_id"`
	}
	if e := send(c.Cloud+"/api/automation/submissions", c.CloudKey, map[string]any{"submission_id": v.ID, "files": v.Files}, &cloud); e != nil {
		return nil, e
	}
	if !formUUID.MatchString(cloud.Folder) {
		return nil, fmt.Errorf("invalid folder receipt")
	}
	link := c.Cloud + "/#/files/" + cloud.Folder
	var task struct {
		ID string `json:"taskId"`
	}
	description := strings.TrimSpace(v.Text) + "\n\nФайлы заявки: " + link + "\nSocialNet · заявка " + v.ID
	if e := send(c.Messenger+"/v1/automation/tasks", c.MessengerKey, map[string]string{"submissionId": v.ID, "title": strings.TrimSpace(v.Title), "description": description}, &task); e != nil {
		return nil, e
	}
	if !formUUID.MatchString(task.ID) {
		return nil, fmt.Errorf("invalid task receipt")
	}
	return map[string]string{"task_id": task.ID, "messenger_url": c.Messenger + "/web/", "folder_url": link}, nil
}
