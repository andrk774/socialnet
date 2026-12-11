package httpapi

import (
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"socialnet/internal/store"
	"strconv"
	"strings"
	"time"
)

type approvalStep struct {
	Label    string `json:"label"`
	Approver int64  `json:"approver_id"`
}

func (s *Server) workflowRoutes(r chi.Router) {
	r.Get("/communities/{id}/workflows", s.workflowList)
	r.Post("/communities/{id}/workflows", s.workflowSave)
	r.Post("/communities/{id}/workflow-runs", s.workflowStart)
	r.Post("/communities/{id}/workflow-runs/{run}/decision", s.workflowDecision)
}
func (s *Server) workflowCommunity(w http.ResponseWriter, r *http.Request) (*store.Community, bool) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return nil, false
	}
	c, e := s.store.CommunityByID(r.Context(), userIDFrom(r.Context()), id)
	if errors.Is(e, store.ErrNotFound) {
		writeError(w, 404, "not_found", "Сообщество недоступно")
		return nil, false
	}
	if e != nil {
		s.internalError(w, r, e)
		return nil, false
	}
	if c.Hidden || !store.RoleAtLeast(c.MyRole, "member") || viewerFrom(r.Context()).Bot != 0 {
		writeError(w, 403, "forbidden", "Нужно участие в сообществе")
		return nil, false
	}
	return c, true
}
func (s *Server) workflowList(w http.ResponseWriter, r *http.Request) {
	c, ok := s.workflowCommunity(w, r)
	if !ok {
		return
	}
	var raw []byte
	e := s.store.Pool().QueryRow(r.Context(), `SELECT jsonb_build_object('can_edit',$3::boolean,
 'flows',COALESCE((SELECT jsonb_agg(x ORDER BY id) FROM (SELECT id,name,steps,enabled,jsonb_build_object('kind',trigger_kind,'minutes',trigger_minutes,'title',trigger_title,'description',trigger_description,'next_run_at',next_trigger_at,'last_error',trigger_last_error) AS trigger FROM community_workflows WHERE community_id=$1 AND (enabled OR $3) ORDER BY id LIMIT 50)x),'[]'),
 'members',COALESCE((SELECT jsonb_agg(x ORDER BY username) FROM (SELECT u.id,u.username FROM community_members m JOIN users u ON u.id=m.user_id WHERE m.community_id=$1 AND u.deleted_at IS NULL AND u.banned_at IS NULL ORDER BY u.username LIMIT 1000)x),'[]'),
 'runs',COALESCE((SELECT jsonb_agg(x ORDER BY updated_at DESC) FROM (SELECT id,workflow_id,initiator_id,title,description,steps,current_step,status,decisions,updated_at FROM workflow_runs
 WHERE community_id=$1 AND ($3 OR initiator_id=$2 OR EXISTS(SELECT 1 FROM jsonb_array_elements(steps) step WHERE (step->>'approver_id')::bigint=$2)) ORDER BY updated_at DESC LIMIT 100)x),'[]'))`, c.ID, userIDFrom(r.Context()), store.RoleAtLeast(c.MyRole, "admin")).Scan(&raw)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, json.RawMessage(raw))
}
func (s *Server) workflowSave(w http.ResponseWriter, r *http.Request) {
	c, ok := s.communityAdmin(w, r)
	if !ok {
		return
	}
	var v struct {
		ID      int64            `json:"id"`
		Name    string           `json:"name"`
		Steps   []approvalStep   `json:"steps"`
		Enabled bool             `json:"enabled"`
		Trigger *workflowTrigger `json:"trigger"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	v.Name = strings.TrimSpace(v.Name)
	if v.ID < 0 || !validFormText(v.Name, 1, 160) || len(v.Steps) < 1 || len(v.Steps) > 10 || !validWorkflowTrigger(v.Trigger) {
		writeError(w, 422, "validation", "Название и от 1 до 10 этапов согласования")
		return
	}
	tx, e := s.store.Pool().Begin(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, e = tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(714031115,$1::integer)`, c.ID); e != nil {
		s.internalError(w, r, e)
		return
	}
	for i := range v.Steps {
		step := &v.Steps[i]
		step.Label = strings.TrimSpace(step.Label)
		var exists bool
		if !validFormText(step.Label, 1, 160) || step.Approver <= 0 {
			writeError(w, 422, "validation", "Укажите название этапа и согласующего")
			return
		}
		e = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM community_members m JOIN users u ON u.id=m.user_id WHERE m.community_id=$1 AND u.id=$2 AND u.deleted_at IS NULL AND u.banned_at IS NULL)`, c.ID, step.Approver).Scan(&exists)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if !exists {
			writeError(w, 422, "approver", "Согласующий должен быть участником сообщества")
			return
		}
	}
	steps, _ := json.Marshal(v.Steps)
	if v.ID == 0 {
		var count int
		e = tx.QueryRow(r.Context(), `SELECT count(*) FROM community_workflows WHERE community_id=$1`, c.ID).Scan(&count)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if count >= 50 {
			writeError(w, 409, "limit", "Не больше 50 сценариев на сообщество")
			return
		}
		e = tx.QueryRow(r.Context(), `INSERT INTO community_workflows(community_id,name,steps,enabled) VALUES($1,$2,$3,$4) RETURNING id`, c.ID, v.Name, steps, v.Enabled).Scan(&v.ID)
	} else {
		var returned int64
		e = tx.QueryRow(r.Context(), `UPDATE community_workflows SET name=$3,steps=$4,enabled=$5,updated_at=now() WHERE id=$1 AND community_id=$2 RETURNING id`, v.ID, c.ID, v.Name, steps, v.Enabled).Scan(&returned)
	}
	if errors.Is(e, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Сценарий не найден")
		return
	}
	var token string
	if e == nil {
		token, e = saveWorkflowTrigger(r.Context(), tx, v.ID, userIDFrom(r.Context()), v.Trigger)
	}
	if e == nil {
		e = tx.Commit(r.Context())
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	result := map[string]any{"id": v.ID}
	if token != "" {
		result["trigger_token"] = token
	}
	writeJSON(w, 200, result)
}
func (s *Server) workflowStart(w http.ResponseWriter, r *http.Request) {
	c, ok := s.workflowCommunity(w, r)
	if !ok {
		return
	}
	var v struct {
		ID          string `json:"id"`
		Flow        int64  `json:"workflow_id"`
		Title       string `json:"title"`
		Description string `json:"description"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !formUUID.MatchString(v.ID) || !validFormText(v.Title, 1, 160) || !validFormText(v.Description, 0, 4000) {
		writeError(w, 422, "validation", "Проверьте тему и описание")
		return
	}
	uid := userIDFrom(r.Context())
	tx, e := s.store.Pool().Begin(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, e = tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(714031116,$1::integer)`, uid); e != nil {
		s.internalError(w, r, e)
		return
	}
	var existing string
	e = tx.QueryRow(r.Context(), `SELECT id::text FROM workflow_runs WHERE id=$1 AND initiator_id=$2 AND community_id=$3 AND workflow_id=$4 AND title=$5 AND description=$6`, v.ID, uid, c.ID, v.Flow, v.Title, v.Description).Scan(&existing)
	if e == nil {
		writeJSON(w, 200, map[string]any{"id": existing})
		return
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		s.internalError(w, r, e)
		return
	}
	var count int
	e = tx.QueryRow(r.Context(), `SELECT count(*) FROM workflow_runs WHERE initiator_id=$1 AND created_at>now()-interval '1 hour'`, uid).Scan(&count)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if count >= 20 {
		writeError(w, 429, "limit", "Не больше 20 запусков в час")
		return
	}
	var steps []byte
	e = tx.QueryRow(r.Context(), `SELECT steps FROM community_workflows WHERE id=$1 AND community_id=$2 AND enabled`, v.Flow, c.ID).Scan(&steps)
	if errors.Is(e, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Сценарий выключен или не найден")
		return
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	var parsed []approvalStep
	if e = json.Unmarshal(steps, &parsed); e != nil {
		s.internalError(w, r, e)
		return
	}
	for _, step := range parsed {
		var eligible bool
		e = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM community_members m JOIN users u ON u.id=m.user_id WHERE m.community_id=$1 AND u.id=$2 AND u.deleted_at IS NULL AND u.banned_at IS NULL)`, c.ID, step.Approver).Scan(&eligible)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if !eligible {
			writeError(w, 409, "approver_unavailable", "Согласующий больше не участвует в сообществе. Администратору нужно обновить сценарий.")
			return
		}
	}
	tag, e := tx.Exec(r.Context(), `INSERT INTO workflow_runs(id,workflow_id,community_id,initiator_id,title,description,steps) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING`, v.ID, v.Flow, c.ID, uid, v.Title, v.Description, steps)
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "conflict", "Идентификатор уже использован другой заявкой")
		return
	}
	e = workflowNotice(r, tx, parsed[0].Approver, "Новая заявка на согласование в сообществе №"+strconv.FormatInt(c.ID, 10))
	if e == nil {
		e = tx.Commit(r.Context())
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	writeJSON(w, 201, map[string]any{"id": v.ID})
}
func workflowNotice(r *http.Request, tx pgx.Tx, uid int64, body string) error {
	_, e := tx.Exec(r.Context(), `INSERT INTO notifications(user_id,type,body) VALUES($1,'system',$2)`, uid, body)
	return e
}
func (s *Server) workflowDecision(w http.ResponseWriter, r *http.Request) {
	c, ok := s.workflowCommunity(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "run")
	if !formUUID.MatchString(id) {
		writeError(w, 404, "not_found", "Заявка не найдена")
		return
	}
	var v struct {
		Step     int    `json:"step"`
		Decision string `json:"decision"`
		Comment  string `json:"comment"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if (v.Decision != "approve" && v.Decision != "reject" && v.Decision != "cancel") || !validFormText(v.Comment, 0, 1000) {
		writeError(w, 422, "validation", "Проверьте решение и комментарий")
		return
	}
	tx, e := s.store.Pool().Begin(r.Context())
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var steps []byte
	var current int
	var status string
	var initiator int64
	e = tx.QueryRow(r.Context(), `SELECT steps,current_step,status,initiator_id FROM workflow_runs WHERE id=$1 AND community_id=$2 FOR UPDATE`, id, c.ID).Scan(&steps, &current, &status, &initiator)
	if errors.Is(e, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Заявка не найдена")
		return
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	var parsed []approvalStep
	if e = json.Unmarshal(steps, &parsed); e != nil {
		s.internalError(w, r, e)
		return
	}
	if status != "pending" || current != v.Step || current >= len(parsed) {
		writeError(w, 409, "stale", "Этап уже изменился. Обновите список")
		return
	}
	uid := userIDFrom(r.Context())
	if v.Decision == "cancel" {
		if uid != initiator && !store.RoleAtLeast(c.MyRole, "admin") {
			writeError(w, 403, "forbidden", "Отмена доступна автору и администратору")
			return
		}
		status = "cancelled"
	} else {
		if uid != parsed[current].Approver {
			writeError(w, 403, "forbidden", "Решение принимает назначенный согласующий")
			return
		}
		if v.Decision == "reject" {
			status = "rejected"
		} else {
			current++
			if current == len(parsed) {
				status = "approved"
			}
		}
	}
	receipt, _ := json.Marshal([]map[string]any{{"step": v.Step, "actor_id": uid, "decision": v.Decision, "comment": v.Comment, "at": time.Now().UTC()}})
	_, e = tx.Exec(r.Context(), `UPDATE workflow_runs SET current_step=$2,status=$3,decisions=decisions||$4::jsonb,updated_at=now() WHERE id=$1`, id, current, status, receipt)
	if e == nil {
		target := initiator
		if status == "pending" {
			target = parsed[current].Approver
		}
		e = workflowNotice(r, tx, target, "Обновлено согласование в сообществе №"+strconv.FormatInt(c.ID, 10))
	}
	if e == nil {
		e = tx.Commit(r.Context())
	}
	if e != nil {
		s.internalError(w, r, e)
		return
	}
	w.WriteHeader(204)
}
