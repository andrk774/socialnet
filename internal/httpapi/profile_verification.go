package httpapi

import (
	"errors"
	"github.com/jackc/pgx/v5"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
)

type verificationRequest struct {
	UserID      int64      `json:"user_id"`
	Username    string     `json:"username"`
	Name        string     `json:"name"`
	Status      string     `json:"status"`
	Category    string     `json:"category"`
	EvidenceURL string     `json:"evidence_url"`
	Statement   string     `json:"statement"`
	Reason      string     `json:"reason"`
	SubmittedAt time.Time  `json:"submitted_at"`
	ReviewedAt  *time.Time `json:"reviewed_at"`
}

const verificationSelect = `SELECT v.user_id,u.username,u.first_name||' '||u.last_name,v.status,v.category,v.evidence_url,v.statement,v.reason,v.submitted_at,v.reviewed_at FROM profile_verifications v JOIN users u ON u.id=v.user_id `

func scanVerification(row pgx.Row) (verificationRequest, error) {
	var v verificationRequest
	err := row.Scan(&v.UserID, &v.Username, &v.Name, &v.Status, &v.Category, &v.EvidenceURL, &v.Statement, &v.Reason, &v.SubmittedAt, &v.ReviewedAt)
	return v, err
}
func (s *Server) handleMyVerification(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		v, err := scanVerification(s.store.Pool().QueryRow(r.Context(), verificationSelect+`WHERE v.user_id=$1`, me))
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, 200, map[string]string{"status": "none"})
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, v)
		return
	}
	var input struct {
		Category    string `json:"category"`
		EvidenceURL string `json:"evidence_url"`
		Statement   string `json:"statement"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	input.EvidenceURL = strings.TrimSpace(input.EvidenceURL)
	input.Statement = strings.TrimSpace(input.Statement)
	u, err := url.Parse(input.EvidenceURL)
	if (input.Category != "person" && input.Category != "creator" && input.Category != "organization") || err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || len(input.EvidenceURL) > 2048 || utf8.RuneCountInString(input.Statement) < 20 || utf8.RuneCountInString(input.Statement) > 2000 {
		writeError(w, 422, "validation", "Укажите категорию, HTTPS-ссылку и пояснение от 20 до 2000 символов")
		return
	}
	// One active request per user. Reapplication cannot erase an existing approval.
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO profile_verifications(user_id,status,category,evidence_url,statement) VALUES($1,'pending',$2,$3,$4)
 ON CONFLICT(user_id) DO UPDATE SET status='pending',category=EXCLUDED.category,evidence_url=EXCLUDED.evidence_url,statement=EXCLUDED.statement,reason='',submitted_at=now(),reviewed_at=NULL,reviewed_by=NULL
 WHERE profile_verifications.status IN ('rejected','revoked') AND profile_verifications.reviewed_at<now()-interval '7 days'`, me, input.Category, input.EvidenceURL, input.Statement)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "verification_exists", "Заявка уже на рассмотрении, одобрена или ещё не прошло 7 дней после решения")
		return
	}
	w.WriteHeader(204)
}
func (s *Server) handleVerificationQueue(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status == "" {
		status = "pending"
	}
	if status != "pending" && status != "approved" && status != "rejected" && status != "revoked" {
		writeError(w, 422, "validation", "Неизвестный статус")
		return
	}
	p := pageParams(r)
	rows, err := s.store.Pool().Query(r.Context(), verificationSelect+`WHERE v.status=$1 AND v.user_id<$2 AND u.deleted_at IS NULL AND u.banned_at IS NULL ORDER BY v.user_id DESC LIMIT $3`, status, p.Before, p.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	items := []verificationRequest{}
	for rows.Next() {
		v, e := scanVerification(rows)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		items = append(items, v)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, list(items, p.Limit, func(v verificationRequest) int64 { return v.UserID }))
}
func (s *Server) handleVerificationDecision(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	me := userIDFrom(r.Context())
	if id == me {
		writeError(w, 403, "self_review", "Свою заявку должен рассмотреть другой администратор")
		return
	}
	var input struct {
		Status string `json:"status"`
		Reason string `json:"reason"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	input.Reason = strings.TrimSpace(input.Reason)
	if (input.Status != "approved" && input.Status != "rejected" && input.Status != "revoked") || utf8.RuneCountInString(input.Reason) < 10 || utf8.RuneCountInString(input.Reason) > 1000 {
		writeError(w, 422, "validation", "Укажите решение и основание от 10 до 1000 символов")
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE profile_verifications v SET status=$2,reason=$3,reviewed_at=now(),reviewed_by=$4 WHERE user_id=$1
 AND ((status='pending' AND $2 IN ('approved','rejected')) OR (status='approved' AND $2='revoked'))
 AND EXISTS(SELECT 1 FROM users u WHERE u.id=v.user_id AND u.deleted_at IS NULL AND u.banned_at IS NULL)`, id, input.Status, input.Reason, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "verification_changed", "Статус заявки изменился или аккаунт недоступен. Обновите список")
		return
	}
	s.modLog(r, "verification:"+input.Status, "user", id, nil, input.Reason)
	w.WriteHeader(204)
}
