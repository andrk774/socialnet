package httpapi

import (
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type reportReceipt struct {
	ID          int64     `json:"id"`
	Target      string    `json:"target_type"`
	Status      string    `json:"status"`
	Created     time.Time `json:"created_at"`
	Reason      string    `json:"reason"`
	Explanation string    `json:"explanation"`
	Appeal      string    `json:"appeal"`
	State       string    `json:"appeal_state"`
	Reply       string    `json:"appeal_reply"`
}

func (s *Server) myReports(w http.ResponseWriter, r *http.Request)      { s.listReceipts(w, r, false) }
func (s *Server) pendingAppeals(w http.ResponseWriter, r *http.Request) { s.listReceipts(w, r, true) }

func (s *Server) listReceipts(w http.ResponseWriter, r *http.Request, staff bool) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	var before int64
	if value := r.URL.Query().Get("before"); value != "" {
		n, e := strconv.ParseInt(value, 10, 64)
		if e != nil || n < 1 {
			writeError(w, 422, "invalid_cursor", "invalid before")
			return
		}
		before = n
	}
	// Role is enforced by the router. Never accept a reporter ID or a staff flag from the client.
	scope := "reporter_id=$1"
	if staff {
		scope = "appeal_state='pending' AND handled_by IS DISTINCT FROM $1 AND reporter_id<>$1"
	}
	rows, err := s.store.Pool().Query(ctx, `SELECT id,target_type,status,created_at,reason,decision_text,appeal,appeal_state,appeal_reply
 FROM reports WHERE `+scope+` AND ($2::bigint=0 OR id<$2) ORDER BY id DESC LIMIT 51`, userIDFrom(ctx), before)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	receipts, err := pgx.CollectRows(rows, pgx.RowToStructByPos[reportReceipt])
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	out := map[string]any{"items": receipts}
	if len(receipts) > 50 {
		out["before"] = receipts[49].ID
		out["items"] = receipts[:50]
	}
	writeJSON(w, 200, out)
}

func (s *Server) submitAppeal(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var req struct {
		Text string `json:"text"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Text = strings.TrimSpace(req.Text)
	if req.Text == "" || utf8.RuneCountInString(req.Text) > 1000 || strings.ContainsRune(req.Text, 0) {
		writeError(w, 422, "invalid_appeal", "provide 1 to 1000 characters")
		return
	}
	ctx := r.Context()
	tag, err := s.store.Pool().Exec(ctx, `UPDATE reports SET appeal=$3,appeal_at=now(),appeal_state='pending'
 WHERE id=$1 AND reporter_id=$2 AND status<>'open' AND appeal_state=''`, id, userIDFrom(ctx), req.Text)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "unavailable", "no decision available for appeal")
		return
	}
	w.WriteHeader(204)
}

func (s *Server) reviewAppeal(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var req struct {
		Action string `json:"action"`
		Reply  string `json:"reply"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Reply = strings.TrimSpace(req.Reply)
	if (req.Action != "upheld" && req.Action != "reopened") || req.Reply == "" || utf8.RuneCountInString(req.Reply) > 1000 || strings.ContainsRune(req.Reply, 0) {
		writeError(w, 422, "invalid_review", "provide a review action and a private reply")
		return
	}
	// Reopening returns the receipt to the queue. It never unbans or republishes a target.
	ctx := r.Context()
	tag, err := s.store.Pool().Exec(ctx, `UPDATE reports SET appeal_state=$3,appeal_reply=$4,appeal_reviewer=$2,appeal_reviewed_at=now(),
 status=CASE WHEN $3='reopened' THEN 'open' ELSE status END,
 handled_at=CASE WHEN $3='reopened' THEN NULL ELSE handled_at END,
 handled_by=CASE WHEN $3='reopened' THEN NULL ELSE handled_by END
 WHERE id=$1 AND appeal_state='pending' AND reporter_id<>$2 AND handled_by IS DISTINCT FROM $2`, id, userIDFrom(ctx), req.Action, req.Reply)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "unavailable", "appeal unavailable or requires another moderator")
		return
	}
	w.WriteHeader(204)
}
