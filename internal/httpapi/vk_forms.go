package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
)

// Only explicitly enrolled groups and forms may forward data to the local operator.
// The operator is the local inbox owner. Never bind a VK user id to a local user.
type vkEntry struct {
	Secret       string  `json:"secret"`
	Confirmation string  `json:"confirmation"`
	Forms        []int64 `json:"forms"`
}
type vkLead struct {
	ID      int64 `json:"lead_id"`
	Group   int64 `json:"group_id"`
	Form    int64 `json:"form_id"`
	Answers []struct {
		Key      string `json:"key"`
		Question string `json:"question"`
		Answer   string `json:"answer"`
	} `json:"answers"`
}

func (s *Server) vkCallback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	cfg, ok := formConfig()
	var entries map[string]vkEntry
	if !ok || json.Unmarshal([]byte(os.Getenv("SOCIAL_VK_FORMS_JSON")), &entries) != nil || len(entries) == 0 {
		w.WriteHeader(404)
		return
	}
	var v struct {
		Type   string `json:"type"`
		Group  int64  `json:"group_id"`
		Event  string `json:"event_id"`
		Secret string `json:"secret"`
		Object vkLead `json:"object"`
	}
	// VK adds API version, form name and user metadata. Ignore unrelated keys, including any sender supplied in the payload.
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10))
	if dec.Decode(&v) != nil || dec.Decode(new(any)) != io.EOF {
		w.WriteHeader(400)
		return
	}
	ent, found := entries[strconv.FormatInt(v.Group, 10)]
	if v.Group <= 0 || !found || len(ent.Secret) < 16 || subtle.ConstantTimeCompare([]byte(v.Secret), []byte(ent.Secret)) != 1 {
		w.WriteHeader(403)
		return
	}
	if v.Type == "confirmation" {
		if !validFormText(ent.Confirmation, 1, 160) {
			w.WriteHeader(503)
			return
		}
		_, _ = w.Write([]byte(ent.Confirmation))
		return
	}
	if v.Type != "lead_forms_new" {
		w.WriteHeader(422)
		return
	}
	obj := v.Object
	allowed := false
	for _, id := range ent.Forms {
		if id > 0 && id == obj.Form {
			allowed = true
		}
	}
	if !allowed || obj.Group != 0 && obj.Group != v.Group {
		w.WriteHeader(403)
		return
	}
	if obj.ID <= 0 || !validFormText(v.Event, 1, 160) || len(obj.Answers) > 100 {
		w.WriteHeader(422)
		return
	}
	// Both locks and uniqueness are scoped to this group. Reply only after commit.
	ctx := r.Context()
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('socialnet-vk:'||$1::bigint::text,0))", v.Group); err != nil {
		s.internalError(w, r, err)
		return
	}
	var prior int64
	err = tx.QueryRow(ctx, "SELECT lead_id FROM vk_form_events WHERE group_id=$1 AND event_id=$2", v.Group, v.Event).Scan(&prior)
	if err == nil {
		if prior != obj.ID {
			w.WriteHeader(409)
			return
		}
		_, _ = w.Write([]byte("ok"))
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		s.internalError(w, r, err)
		return
	}
	var sid string
	err = tx.QueryRow(ctx, "SELECT submission_id::text FROM vk_form_leads WHERE group_id=$1 AND lead_id=$2", v.Group, obj.ID).Scan(&sid)
	if errors.Is(err, pgx.ErrNoRows) {
		var text strings.Builder
		fmt.Fprintf(&text, "Сообщество VK №%d · форма №%d · заявка №%d", v.Group, obj.Form, obj.ID)
		for _, a := range obj.Answers {
			label := strings.TrimSpace(a.Question)
			if label == "" {
				label = strings.TrimSpace(a.Key)
			}
			if label == "" {
				label = "Ответ"
			}
			fmt.Fprintf(&text, "\n%s — %s", label, strings.TrimSpace(a.Answer))
		}
		if !validFormText(text.String(), 1, 4000) || strings.ContainsRune(text.String(), 0) || strings.ContainsRune(v.Event, 0) {
			w.WriteHeader(422)
			return
		}
		err = tx.QueryRow(ctx, "SELECT gen_random_uuid()::text FROM users WHERE id=$1 AND deleted_at IS NULL AND banned_at IS NULL", cfg.Owner).Scan(&sid)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		item := workflowInput{ID: sid, Title: fmt.Sprintf("VK · сообщество %d · заявка %d", v.Group, obj.ID), Text: text.String(), Files: []workflowFile{}}
		raw, _ := json.Marshal(item)
		hash := sha256.Sum256(raw)
		_, err = tx.Exec(ctx, `INSERT INTO form_submissions(id,sender_id,recipient_id,title,payload,payload_hash)
    VALUES ($1,$2,$2,$3,$4,$5)`, sid, cfg.Owner, item.Title, string(raw), hex.EncodeToString(hash[:]))
		if err == nil {
			_, err = tx.Exec(ctx, "INSERT INTO vk_form_leads(group_id,lead_id,submission_id) VALUES ($1,$2,$3)", v.Group, obj.ID, sid)
		}
	}
	if err == nil {
		_, err = tx.Exec(ctx, "INSERT INTO vk_form_events(group_id,event_id,lead_id) VALUES($1,$2,$3)", v.Group, v.Event, obj.ID)
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	_, _ = w.Write([]byte("ok"))
}
