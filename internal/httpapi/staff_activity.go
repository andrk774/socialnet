package httpapi

import (
	"errors"
	"net/http"
	"net/netip"
	"os"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/oschwald/maxminddb-golang/v2"
)

func reviewScope(scope string) bool {
	switch scope {
	case "messages", "photos", "search", "logins", "videos", "music":
		return true
	}
	return false
}

// Only the account holder can grant a temporary window for one media type.
// Revoke previous reviews even on renewal, so an old case never resumes.
func (s *Server) handleActivitySharing(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if viewerFrom(r.Context()).API {
		writeError(w, 403, "forbidden", "Нужен вход в аккаунт")
		return
	}
	ctx := r.Context()
	uid := userIDFrom(ctx)
	pool := s.store.Pool()
	if r.Method == http.MethodPut {
		var req struct {
			Scope   string `json:"scope"`
			Enabled *bool  `json:"enabled"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if (req.Scope != "videos" && req.Scope != "music") || req.Enabled == nil {
			writeError(w, 422, "validation", "Укажите раздел и разрешение")
			return
		}
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			var owner int64
			if e := tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`, uid).Scan(&owner); e != nil {
				return e
			}
			if _, e := tx.Exec(ctx, `DELETE FROM support_activity_shares WHERE user_id=$1 AND scope=$2`, uid, req.Scope); e != nil {
				return e
			}
			if _, e := tx.Exec(ctx, `UPDATE staff_access_reviews SET revoked_at=now() WHERE subject_id=$1 AND scope=$2 AND revoked_at IS NULL AND expires_at>now()`, uid, req.Scope); e != nil {
				return e
			}
			if *req.Enabled {
				_, e := tx.Exec(ctx, `INSERT INTO support_activity_shares(user_id,scope,expires_at) VALUES($1,$2,now()+interval '30 minutes')`, uid, req.Scope)
				return e
			}
			return nil
		})
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	var videos, music *time.Time
	if err := pool.QueryRow(ctx, `SELECT max(expires_at) FILTER(WHERE scope='videos'),max(expires_at) FILTER(WHERE scope='music')
 FROM support_activity_shares WHERE user_id=$1 AND expires_at>now()`, uid).Scan(&videos, &music); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"videos": videos, "music": music})
}

func (s *Server) activityPermission(w http.ResponseWriter, r *http.Request, tx pgx.Tx, review staffReview) (*time.Time, bool) {
	if review.Scope != "videos" && review.Scope != "music" {
		return nil, true
	}
	var until time.Time
	// At creation lock the grant before inserting the review. During reads
	// the review is already locked, and revocation also closes the review.
	query := `SELECT expires_at FROM support_activity_shares WHERE user_id=$1 AND scope=$2 AND expires_at>now()`
	if review.ID == "" {
		query += " FOR SHARE"
	}
	err := tx.QueryRow(r.Context(), query, review.SubjectID, review.Scope).Scan(&until)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 403, "sharing_required", "Пользователь не разрешил просмотр этого раздела или срок доступа истёк")
		return nil, false
	}
	if err != nil {
		s.internalError(w, r, err)
		return nil, false
	}
	return &until, true
}

type loginActivity struct {
	Type  string      `json:"type"`
	At    time.Time   `json:"at"`
	IP    *netip.Addr `json:"ip"`
	Agent string      `json:"agent"`
	Place string      `json:"place,omitempty"`
}
type videoActivity struct {
	Title    string    `json:"title"`
	At       time.Time `json:"at"`
	Position int       `json:"position"`
	Duration int       `json:"duration"`
}
type listenActivity struct {
	Title  string `json:"title"`
	Artist string `json:"artist"`
	Day    string `json:"day"`
}
type playingActivity struct {
	Title   string    `json:"title"`
	Artist  string    `json:"artist"`
	SavedAt time.Time `json:"saved_at"`
}

// Resolve a coarse network location locally. No address goes to an external service.
func loginPlace(db *maxminddb.Reader, addr *netip.Addr) string {
	if addr == nil {
		return ""
	}
	ip := addr.Unmap()
	if ip.IsLoopback() {
		return "Локальное устройство"
	}
	if ip.IsPrivate() || ip.IsLinkLocalUnicast() {
		return "Внутренняя сеть"
	}
	if db == nil || !ip.IsGlobalUnicast() {
		return ""
	}
	type names struct {
		Names map[string]string `maxminddb:"names"`
	}
	var rec struct {
		Country names `maxminddb:"country"`
		City    names `maxminddb:"city"`
	}
	if db.Lookup(ip).Decode(&rec) != nil {
		return ""
	}
	local := func(v names) string {
		if v.Names["ru"] != "" {
			return v.Names["ru"]
		}
		return v.Names["en"]
	}
	country, city := local(rec.Country), local(rec.City)
	if country == "" {
		return city
	}
	if city == "" || city == country {
		return country
	}
	return city + ", " + country
}

// Recheck the grant while the panel is visible without rereading the records.
func (s *Server) handleActivityStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	scope := chi.URLParam(r, "scope")
	switch scope {
	case "logins", "videos", "music", "search":
	default:
		writeError(w, 404, "not_found", "Нет такого раздела")
		return
	}
	tx, _, ok := s.beginPrivateRead(w, r, scope)
	if !ok {
		return
	}
	_ = tx.Rollback(r.Context())
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) staffActivity(scope string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		ctx := r.Context()
		tx, review, ok := s.beginPrivateRead(w, r, scope)
		if !ok {
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		uid := review.SubjectID
		count := 0
		out := map[string]any{"as_of": time.Now().UTC()}
		switch scope {
		case "logins":
			var db *maxminddb.Reader
			if path := os.Getenv("SOCIAL_LOGIN_GEOIP_MMDB"); path != "" {
				db, _ = maxminddb.Open(path)
				if db != nil {
					defer func() { _ = db.Close() }()
				}
			}
			out["geo_available"] = db != nil
			rows, err := tx.Query(ctx, `SELECT type,created_at,ip,user_agent FROM security_events
    WHERE user_id=$1 AND type IN ('login','login_new_device','login_mobile','login_oidc','login_failed','2fa_failed','register')
    AND cleared_at IS NULL AND created_at>now()-interval '30 days' AND created_at<=now()
    ORDER BY created_at DESC,id DESC LIMIT 100`, uid)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (loginActivity, error) {
				var item loginActivity
				e := row.Scan(&item.Type, &item.At, &item.IP, &item.Agent)
				item.Place = loginPlace(db, item.IP)
				return item, e
			})
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			out["items"], count = items, len(items)
		case "videos":
			rows, err := tx.Query(ctx, `SELECT v.title,p.updated_at,floor(p.position_sec)::int,coalesce(v.duration_sec,0)::int
    FROM video_progress p JOIN videos v ON v.id=p.video_id
    WHERE p.user_id=$1 AND p.updated_at>now()-interval '30 days' AND p.updated_at<=now()
      AND v.status='ready' AND video_visible_to($1,v.id) AND video_visible_to($2,v.id)
    ORDER BY p.updated_at DESC,p.video_id LIMIT 100`, uid, userIDFrom(ctx))
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[videoActivity])
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			out["items"], count = items, len(items)
		case "music":
			rows, err := tx.Query(ctx, `SELECT t.title,t.artist,to_char(x.day,'YYYY-MM-DD')
    FROM track_listens x JOIN tracks t ON t.id=x.track_id WHERE x.user_id=$1 AND t.removed_at IS NULL
      AND x.day BETWEEN (now() AT TIME ZONE 'UTC')::date-29 AND (now() AT TIME ZONE 'UTC')::date
    ORDER BY x.day DESC,x.track_id LIMIT 100`, uid)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[listenActivity])
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			out["items"], count = items, len(items)
			var now playingActivity
			err = tx.QueryRow(ctx, `SELECT t.title,t.artist,l.saved_at FROM music_listen l
    JOIN tracks t ON t.id=l.ids[l.selected+1] AND t.removed_at IS NULL
    WHERE l.user_id=$1 AND l.playing AND l.sharing AND l.saved_at>now()-interval '18 seconds'
      AND l.saved_at<=now()`, uid).Scan(&now.Title, &now.Artist, &now.SavedAt)
			if err == nil {
				out["playing"] = now
				count++
			} else if !errors.Is(err, pgx.ErrNoRows) {
				s.internalError(w, r, err)
				return
			}
		default:
			writeError(w, 404, "not_found", "Нет такого раздела")
			return
		}
		if !s.commitPrivateAudit(w, r, tx, "staff.private."+scope, review, map[string]any{"count": count}, 200) {
			return
		}
		writeJSON(w, 200, out)
	}
}
