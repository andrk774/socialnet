package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"socialnet/internal/errorreport"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type workflowTrigger struct {
	Kind        string `json:"kind"`
	Minutes     int    `json:"minutes"`
	Title       string `json:"title"`
	Description string `json:"description"`
	RotateToken bool   `json:"rotate_token,omitempty"`
}

func validWorkflowTrigger(t *workflowTrigger) bool {
	if t == nil {
		return true
	}
	if t.Kind == "manual" {
		return validFormText(t.Title, 0, 160) && validFormText(t.Description, 0, 4000)
	}
	return (t.Kind == "webhook" || t.Kind == "interval" && t.Minutes >= 5 && t.Minutes <= 10080) && validFormText(t.Title, 1, 160) && validFormText(t.Description, 0, 4000)
}

func saveWorkflowTrigger(ctx context.Context, tx pgx.Tx, id, actor int64, t *workflowTrigger) (string, error) {
	if t == nil {
		return "", nil
	}
	if !validWorkflowTrigger(t) {
		return "", errors.New("invalid trigger")
	}
	var secret, hash string
	if t.Kind == "webhook" {
		if err := tx.QueryRow(ctx, `SELECT trigger_token_hash FROM community_workflows WHERE id=$1`, id).Scan(&hash); err != nil {
			return "", err
		}
		if hash == "" || t.RotateToken {
			var b [32]byte
			if _, err := rand.Read(b[:]); err != nil {
				return "", err
			}
			secret = hex.EncodeToString(b[:])
			hash = workflowHash(secret)
		}
	}
	minutes := t.Minutes
	if minutes < 5 || minutes > 10080 {
		minutes = 60
	}
	_, err := tx.Exec(ctx, `UPDATE community_workflows SET trigger_kind=$2,trigger_minutes=$3,trigger_actor_id=$4,trigger_title=$5,trigger_description=$6,trigger_token_hash=$7,
 next_trigger_at=CASE WHEN $2='interval' THEN now()+($3::integer*interval '1 minute') ELSE NULL END,trigger_last_error='' WHERE id=$1`, id, t.Kind, minutes, actor, strings.TrimSpace(t.Title), strings.TrimSpace(t.Description), hash)
	return secret, err
}

func workflowHash(value string) string {
	h := sha256.Sum256([]byte(value))
	return hex.EncodeToString(h[:])
}

var errWorkflowActor = errors.New("workflow actor unavailable")
var errWorkflowApprover = errors.New("workflow approver unavailable")
var errWorkflowQuota = errors.New("workflow launch quota")
var errWorkflowReplay = errors.New("workflow event changed")

// Called under a row lock on the workflow. Event identity and approval snapshot
// are committed together, including the first notification.
func (s *Server) launchWorkflow(ctx context.Context, tx pgx.Tx, flow, community, actor int64, steps []byte, event, title, description string) (string, bool, error) {
	var eligible bool
	err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM community_members m JOIN users u ON u.id=m.user_id WHERE m.community_id=$1 AND u.id=$2 AND m.role IN ('owner','admin') AND u.deleted_at IS NULL AND u.banned_at IS NULL)`, community, actor).Scan(&eligible)
	if err != nil {
		return "", false, err
	}
	if !eligible {
		return "", false, errWorkflowActor
	}
	payload := workflowHash(title + "\x00" + description)
	var existing, oldHash string
	err = tx.QueryRow(ctx, `SELECT run_id::text,payload_hash FROM workflow_launches WHERE workflow_id=$1 AND event_hash=$2`, flow, workflowHash(event)).Scan(&existing, &oldHash)
	if err == nil {
		if oldHash != payload {
			return "", false, errWorkflowReplay
		}
		return existing, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", false, err
	}
	var parsed []approvalStep
	if err = json.Unmarshal(steps, &parsed); err != nil {
		return "", false, err
	}
	if len(parsed) == 0 || len(parsed) > 10 {
		return "", false, errWorkflowApprover
	}
	for _, step := range parsed {
		err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM community_members m JOIN users u ON u.id=m.user_id WHERE m.community_id=$1 AND u.id=$2 AND u.deleted_at IS NULL AND u.banned_at IS NULL)`, community, step.Approver).Scan(&eligible)
		if err != nil {
			return "", false, err
		}
		if !eligible {
			return "", false, errWorkflowApprover
		}
	}
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(714031116,$1::integer)`, actor); err != nil {
		return "", false, err
	}
	var count int
	if err = tx.QueryRow(ctx, `SELECT count(*) FROM workflow_runs WHERE initiator_id=$1 AND created_at>now()-interval '1 hour'`, actor).Scan(&count); err != nil {
		return "", false, err
	}
	if count >= 20 {
		return "", false, errWorkflowQuota
	}
	var b [16]byte
	if _, err = rand.Read(b[:]); err != nil {
		return "", false, err
	}
	b[6] = (b[6] & 15) | 64
	b[8] = (b[8] & 63) | 128
	id := fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
	if _, err = tx.Exec(ctx, `INSERT INTO workflow_runs(id,workflow_id,community_id,initiator_id,title,description,steps) VALUES($1,$2,$3,$4,$5,$6,$7)`, id, flow, community, actor, title, description, steps); err != nil {
		return "", false, err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO workflow_launches(workflow_id,event_hash,payload_hash,run_id) VALUES($1,$2,$3,$4)`, flow, workflowHash(event), payload, id); err != nil {
		return "", false, err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO notifications(user_id,type,body) VALUES($1,'system',$2)`, parsed[0].Approver, "Новая заявка на согласование в сообществе №"+strconv.FormatInt(community, 10)); err != nil {
		return "", false, err
	}
	return id, true, nil
}

func (s *Server) workflowHook(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if !strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ") {
		writeError(w, 401, "unauthorized", "Неверный ключ запуска")
		return
	}
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if len(token) != 64 {
		writeError(w, 401, "unauthorized", "Неверный ключ запуска")
		return
	}
	var v struct {
		Event       string `json:"event_id"`
		Title       string `json:"title"`
		Description string `json:"description"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 32<<10)
	if !decodeJSON(w, r, &v) {
		return
	}
	if !validFormText(v.Event, 1, 128) || !validFormText(v.Title, 0, 160) || !validFormText(v.Description, 0, 4000) {
		writeError(w, 422, "validation", "Проверьте идентификатор события, тему и описание")
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var community, actor int64
	var steps []byte
	var hash, title, description string
	err = tx.QueryRow(r.Context(), `SELECT community_id,trigger_actor_id,steps,trigger_token_hash,trigger_title,trigger_description FROM community_workflows WHERE id=$1 AND enabled AND trigger_kind='webhook' FOR UPDATE`, id).Scan(&community, &actor, &steps, &hash, &title, &description)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && subtle.ConstantTimeCompare([]byte(hash), []byte(workflowHash(token))) != 1 {
		writeError(w, 401, "unauthorized", "Неверный ключ запуска")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if strings.TrimSpace(v.Title) != "" {
		title = v.Title
	}
	if strings.TrimSpace(v.Description) != "" {
		description = v.Description
	}
	run, created, err := s.launchWorkflow(r.Context(), tx, id, community, actor, steps, "hook:"+v.Event, title, description)
	switch {
	case errors.Is(err, errWorkflowQuota):
		writeError(w, 429, "limit", "Лимит запусков исчерпан")
		return
	case errors.Is(err, errWorkflowActor), errors.Is(err, errWorkflowApprover):
		writeError(w, 409, "unavailable", "Администратору нужно обновить участников сценария")
		return
	case errors.Is(err, errWorkflowReplay):
		writeError(w, 409, "conflict", "Событие уже использовано с другим содержимым")
		return
	}
	if err == nil {
		err = tx.Commit(r.Context())
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	status := 200
	if created {
		status = 201
	}
	writeJSON(w, status, map[string]any{"id": run, "created": created})
}

func (s *Server) processWorkflowSchedule(ctx context.Context) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id, community, actor int64
	var minutes int
	var steps []byte
	var title, description string
	var due time.Time
	err = tx.QueryRow(ctx, `SELECT id,community_id,trigger_actor_id,trigger_minutes,steps,trigger_title,trigger_description,next_trigger_at FROM community_workflows WHERE enabled AND trigger_kind='interval' AND next_trigger_at<=now() ORDER BY next_trigger_at FOR UPDATE SKIP LOCKED LIMIT 1`).Scan(&id, &community, &actor, &minutes, &steps, &title, &description, &due)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	_, _, err = s.launchWorkflow(ctx, tx, id, community, actor, steps, "interval:"+due.UTC().Format(time.RFC3339Nano), title, description)
	notice := ""
	if errors.Is(err, errWorkflowActor) || errors.Is(err, errWorkflowApprover) {
		notice = "Проверьте права администратора и участников сценария."
	} else if errors.Is(err, errWorkflowQuota) {
		notice = "Достигнут лимит запусков; повторим в следующий интервал."
	} else if err != nil {
		return false, err
	}
	// Missed periods are coalesced into one launch, never replayed in a burst.
	_, err = tx.Exec(ctx, `UPDATE community_workflows SET next_trigger_at=now()+($2::integer*interval '1 minute'),trigger_last_error=$3 WHERE id=$1`, id, minutes, notice)
	if err == nil {
		err = tx.Commit(ctx)
	}
	return true, err
}

func (s *Server) RunWorkflowScheduler(ctx context.Context) {
	tick := time.NewTicker(15 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			for i := 0; i < 20; i++ {
				worked, err := s.processWorkflowSchedule(ctx)
				if err != nil {
					event := errorreport.CodeEvent("WorkflowScheduleError", "background", 1)
					_ = s.recordProductException(ctx, "socialnet", "worker", exceptionEvent{Type: event.Type, Component: event.Component, Frames: event.Frames})
					s.log.Warn("workflow scheduler failed")
					break
				}
				if !worked {
					break
				}
			}
		}
	}
}
