package httpapi

import (
	"crypto/rand"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// A sandbox ledger: money never enters or leaves the wallet.
type adCampaign struct {
	City        string    `json:"target_city"`
	ID          int64     `json:"id"`
	Owner       int64     `json:"owner_id"`
	Title       string    `json:"title"`
	Body        string    `json:"body"`
	URL         string    `json:"target_url"`
	Advertiser  string    `json:"advertiser"`
	Budget      int64     `json:"budget_kopecks"`
	CPM         int64     `json:"cpm_kopecks"`
	Spent       int64     `json:"spent_milli_kopecks"`
	Impressions int64     `json:"impressions"`
	Clicks      int64     `json:"clicks"`
	Starts      time.Time `json:"starts_at"`
	Ends        time.Time `json:"ends_at"`
	Status      string    `json:"status"`
	Note        string    `json:"review_note"`
}

const adColumns = `id,owner_id,title,body,target_url,advertiser,budget_kopecks,cpm_kopecks,spent_milli_kopecks,impressions,clicks,starts_at,ends_at,status,review_note,target_city`

func (s *Server) adSettings(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var v struct {
		Enabled bool  `json:"enabled"`
		CPM     int64 `json:"cpm_kopecks"`
	}
	if r.Method == http.MethodPut {
		if !decodeJSON(w, r, &v) {
			return
		}
		if v.CPM < 0 || v.CPM > 10000000 || (v.Enabled && v.CPM == 0) {
			writeError(w, 422, "validation", "Укажите тестовый тариф за 1000 показов")
			return
		}
		if _, err := s.store.Pool().Exec(r.Context(), `UPDATE ad_settings SET enabled=$1,cpm_kopecks=$2 WHERE id=true`, v.Enabled, v.CPM); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	if err := s.store.Pool().QueryRow(r.Context(), `SELECT enabled,cpm_kopecks FROM ad_settings WHERE id=true`).Scan(&v.Enabled, &v.CPM); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"enabled": v.Enabled, "cpm_kopecks": v.CPM, "mode": "test", "billing_enabled": false})
}

func (s *Server) adList(staff bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		rows, err := s.store.Pool().Query(r.Context(), `SELECT `+adColumns+` FROM ad_campaigns WHERE ($1 OR owner_id=$2) ORDER BY id DESC LIMIT 200`, staff, userIDFrom(r.Context()))
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		items := []adCampaign{}
		for rows.Next() {
			var c adCampaign
			if err := rows.Scan(&c.ID, &c.Owner, &c.Title, &c.Body, &c.URL, &c.Advertiser, &c.Budget, &c.CPM, &c.Spent, &c.Impressions, &c.Clicks, &c.Starts, &c.Ends, &c.Status, &c.Note, &c.City); err != nil {
				s.internalError(w, r, err)
				return
			}
			items = append(items, c)
		}
		if err := rows.Err(); err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"items": items, "mode": "test"})
	}
}

func validAd(c adCampaign) bool {
	u, err := url.Parse(c.URL)
	return utf8.RuneCountInString(c.City) <= 100 && err == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && len(c.URL) <= 2048 &&
		utf8.RuneCountInString(c.Title) > 0 && utf8.RuneCountInString(c.Title) <= 80 && utf8.RuneCountInString(c.Body) > 0 && utf8.RuneCountInString(c.Body) <= 500 &&
		utf8.RuneCountInString(c.Advertiser) > 0 && utf8.RuneCountInString(c.Advertiser) <= 120 && c.Budget > 0 && c.Budget <= 1000000000 &&
		c.Ends.After(c.Starts) && c.Ends.After(time.Now()) && c.Ends.Sub(c.Starts) <= 180*24*time.Hour
}
func (s *Server) adSave(w http.ResponseWriter, r *http.Request) {
	var c adCampaign
	if !decodeJSON(w, r, &c) {
		return
	}
	c.City = strings.TrimSpace(c.City)
	c.Title = strings.TrimSpace(c.Title)
	c.Body = strings.TrimSpace(c.Body)
	c.Advertiser = strings.TrimSpace(c.Advertiser)
	c.URL = strings.TrimSpace(c.URL)
	if !validAd(c) {
		writeError(w, 422, "validation", "Проверьте текст, HTTPS-ссылку, бюджет и срок кампании (до 180 дней)")
		return
	}
	owner := userIDFrom(r.Context())
	if r.Method == http.MethodPost {
		var count int
		if err := s.store.Pool().QueryRow(r.Context(), `SELECT count(*) FROM ad_campaigns WHERE owner_id=$1`, owner).Scan(&count); err != nil {
			s.internalError(w, r, err)
			return
		}
		if count >= 100 {
			writeError(w, 409, "limit", "Не более 100 тестовых кампаний")
			return
		}
		err := s.store.Pool().QueryRow(r.Context(), `INSERT INTO ad_campaigns(owner_id,title,body,target_url,advertiser,budget_kopecks,starts_at,ends_at,target_city) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, owner, c.Title, c.Body, c.URL, c.Advertiser, c.Budget, c.Starts, c.Ends, c.City).Scan(&c.ID)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 201, map[string]any{"id": c.ID, "status": "draft"})
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	result, err := s.store.Pool().Exec(r.Context(), `UPDATE ad_campaigns SET title=$3,body=$4,target_url=$5,advertiser=$6,budget_kopecks=$7,starts_at=$8,ends_at=$9,status='draft',review_note='',reviewed_by=NULL,target_city=$10 WHERE id=$1 AND owner_id=$2 AND status IN ('draft','rejected')`, id, owner, c.Title, c.Body, c.URL, c.Advertiser, c.Budget, c.Starts, c.Ends, c.City)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if result.RowsAffected() != 1 {
		writeError(w, 409, "not_editable", "Редактировать можно только свой черновик или отклонённую кампанию")
		return
	}
	w.WriteHeader(204)
}

func (s *Server) adAction(staff bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var req struct {
			Action string `json:"action"`
			Note   string `json:"note"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		var sql string
		req.Note = strings.TrimSpace(req.Note)
		if utf8.RuneCountInString(req.Note) > 1000 {
			writeError(w, 422, "validation", "Комментарий слишком длинный")
			return
		}
		if staff {
			switch req.Action {
			case "approve":
				sql = `UPDATE ad_campaigns SET status='active',review_note=$3,reviewed_by=$2 WHERE id=$1 AND owner_id<>$2 AND status='pending' AND ends_at>now() AND cpm_kopecks>0`
			case "reject":
				if req.Note == "" {
					writeError(w, 422, "validation", "Укажите причину отклонения")
					return
				}
				sql = `UPDATE ad_campaigns SET status='rejected',review_note=$3,reviewed_by=$2 WHERE id=$1 AND status IN ('pending','active','paused')`
			default:
				writeError(w, 422, "validation", "Неизвестное действие")
				return
			}
		} else {
			switch req.Action {
			case "submit":
				sql = `UPDATE ad_campaigns SET status='pending',review_note=$3,cpm_kopecks=(SELECT cpm_kopecks FROM ad_settings WHERE id=true) WHERE id=$1 AND owner_id=$2 AND status='draft' AND ends_at>now() AND (SELECT cpm_kopecks FROM ad_settings WHERE id=true)>0`
			case "pause":
				sql = `UPDATE ad_campaigns SET status='paused',review_note=review_note||$3 WHERE id=$1 AND owner_id=$2 AND status='active'`
			case "resume":
				sql = `UPDATE ad_campaigns SET status='active',review_note=review_note||$3 WHERE id=$1 AND owner_id=$2 AND status='paused' AND ends_at>now()`
			default:
				writeError(w, 422, "validation", "Неизвестное действие")
				return
			}
			req.Note = ""
		}
		result, err := s.store.Pool().Exec(r.Context(), sql, id, userIDFrom(r.Context()), req.Note)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if result.RowsAffected() != 1 {
			writeError(w, 409, "transition", "Кампания недоступна для этого действия; проверьте тариф, срок и статус. Самоодобрение запрещено.")
			return
		}
		w.WriteHeader(204)
	}
}

func (s *Server) adServe(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	uid := userIDFrom(r.Context())
	token := rand.Text()
	var id int64
	var title, body, target, advertiser string
	// At most one offer every five minutes and one per campaign/viewer/UTC day.
	err := s.store.Pool().QueryRow(r.Context(), `WITH choice AS (
 SELECT c.id,c.title,c.body,c.target_url,c.advertiser FROM ad_campaigns c JOIN users u ON u.id=c.owner_id
 WHERE (SELECT enabled FROM ad_settings WHERE id=true) AND (c.target_city='' OR lower(c.target_city)=lower((SELECT city FROM users WHERE id=$1))) AND c.status='active' AND c.owner_id<>$1 AND u.banned_at IS NULL
 AND c.starts_at<=now() AND c.ends_at>now() AND c.cpm_kopecks>0 AND c.spent_milli_kopecks+c.cpm_kopecks<=c.budget_kopecks*1000
 AND NOT EXISTS(SELECT 1 FROM subscriptions WHERE user_id=$1 AND expires_at>now())
 AND NOT EXISTS(SELECT 1 FROM ad_deliveries d WHERE d.viewer_id=$1 AND (d.created_at>now()-interval '5 minutes' OR (d.campaign_id=c.id AND d.day=(now() AT TIME ZONE 'UTC')::date)))
 ORDER BY c.impressions,c.id LIMIT 1), delivery AS (
 INSERT INTO ad_deliveries(token,campaign_id,viewer_id) SELECT $2,id,$1 FROM choice ON CONFLICT DO NOTHING RETURNING campaign_id)
 SELECT c.id,c.title,c.body,c.target_url,c.advertiser FROM choice c JOIN delivery d ON d.campaign_id=c.id`, uid, token).Scan(&id, &title, &body, &target, &advertiser)
	if errors.Is(err, pgx.ErrNoRows) {
		w.WriteHeader(204)
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"id": id, "token": token, "title": title, "body": body, "target_url": target, "advertiser": advertiser, "label": "Тестовая реклама", "mode": "test"})
}

func (s *Server) adEvent(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Token string `json:"token"`
		Kind  string `json:"kind"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if len(req.Token) > 80 || (req.Kind != "impression" && req.Kind != "click") {
		writeError(w, 422, "validation", "Некорректное событие")
		return
	}
	tx, err := s.store.Pool().Begin(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var id, rate, spent, budget int64
	var viewed, clicked, enabled bool
	var status string
	var starts, ends, created time.Time
	err = tx.QueryRow(r.Context(), `SELECT c.id,c.cpm_kopecks,c.spent_milli_kopecks,c.budget_kopecks,c.status,c.starts_at,c.ends_at,d.created_at,d.viewed,d.clicked,(SELECT enabled FROM ad_settings WHERE id=true) FROM ad_deliveries d JOIN ad_campaigns c ON c.id=d.campaign_id WHERE d.token=$1 AND d.viewer_id=$2 FOR UPDATE OF c,d`, req.Token, userIDFrom(r.Context())).Scan(&id, &rate, &spent, &budget, &status, &starts, &ends, &created, &viewed, &clicked, &enabled)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Показ не найден")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if (req.Kind == "impression" && viewed) || (req.Kind == "click" && clicked) {
		w.WriteHeader(204)
		return
	}
	now := time.Now()
	if !enabled || status != "active" || now.Before(starts) || !now.Before(ends) || now.Sub(created) > 30*time.Minute || now.Sub(created) < time.Second {
		writeError(w, 409, "inactive", "Показ недоступен или истёк")
		return
	}
	if req.Kind == "impression" {
		if rate <= 0 || spent+rate > budget*1000 {
			writeError(w, 409, "budget", "Тестовый бюджет исчерпан")
			return
		}
		_, err = tx.Exec(r.Context(), `UPDATE ad_campaigns SET impressions=impressions+1,spent_milli_kopecks=spent_milli_kopecks+cpm_kopecks WHERE id=$1`, id)
		if err == nil {
			_, err = tx.Exec(r.Context(), `UPDATE ad_deliveries SET viewed=true WHERE token=$1`, req.Token)
		}
	} else {
		if !viewed {
			writeError(w, 409, "not_viewed", "Показ ещё не подтверждён")
			return
		}
		_, err = tx.Exec(r.Context(), `UPDATE ad_campaigns SET clicks=clicks+1 WHERE id=$1`, id)
		if err == nil {
			_, err = tx.Exec(r.Context(), `UPDATE ad_deliveries SET clicked=true WHERE token=$1`, req.Token)
		}
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}
