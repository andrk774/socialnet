package httpapi

import (
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"net/url"
	"slices"
	"socialnet/internal/store"
	"strings"
	"unicode/utf8"
)

var appCategories = map[string][]string{
	"miniapp": {"Образ жизни", "Еда и напитки", "Развлечения", "Финансы", "Покупки", "Бизнес", "Общение", "Путешествия", "Транспорт", "Новости", "Красота и здоровье", "Образование", "Мероприятия", "Инструменты", "Оплата услуг", "Предсказания", "Другое"},
	"game":    {"Стратегии", "Ролевые", "3D-шутеры", "Гонки", "Гиперказуальные", "Экономические", "Симуляторы", "Головоломки", "Три в ряд", "Приключения", "Настольные", "Азартные", "Общение", "Аркады", "Словесные"},
	"plugin":  {"Рассылки", "Виджеты для сообщества", "Сбор заявок", "Онлайн-запись и бронирование", "Чат-боты", "Рейтинг активности подписчиков", "Сбор донатов", "Опросы и голосования", "Продажа билетов", "Проведение конкурсов", "Развлечения", "Управление", "Мониторинг игровых серверов", "Социальные сервисы", "Доставка", "Конструкторы", "Рандомайзеры", "Голосовалки", "Приложения для поддержки", "Тематические/анонимные чаты"},
}

type appBlock struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
	URL  string `json:"url,omitempty"`
}
type appListing struct {
	ID          int64       `json:"id"`
	OwnerID     int64       `json:"owner_id"`
	Name        string      `json:"name"`
	NoCode      bool        `json:"no_code"`
	Kind        string      `json:"kind"`
	Category    string      `json:"category"`
	Description string      `json:"description"`
	LaunchURL   string      `json:"launch_url"`
	Published   bool        `json:"published"`
	Blocks      []appBlock  `json:"blocks"`
	Revision    int64       `json:"revision"`
	Editor      bool        `json:"editor"`
	HostedCode  *hostedCode `json:"hosted_code"`
}

const listingCols = `a.id,a.owner_id,a.name,a.no_code,COALESCE(l.kind,'miniapp'),COALESCE(l.category,'Другое'),COALESCE(l.description,''),COALESCE(l.launch_url,''),COALESCE(l.published,false),COALESCE(l.blocks,'[]'),COALESCE(l.revision,0),EXISTS(SELECT 1 FROM app_editors e WHERE e.app_id=a.id AND e.user_id=$1 AND e.accepted),COALESCE(l.hosted_code,'null')`

func readListing(row pgx.Row) (appListing, error) {
	var a appListing
	var blocks []byte
	var code []byte
	err := row.Scan(&a.ID, &a.OwnerID, &a.Name, &a.NoCode, &a.Kind, &a.Category, &a.Description, &a.LaunchURL, &a.Published, &blocks, &a.Revision, &a.Editor, &code)
	if err == nil {
		err = json.Unmarshal(blocks, &a.Blocks)
	}
	if err == nil {
		err = json.Unmarshal(code, &a.HostedCode)
	}
	return a, err
}
func validLaunch(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && len(raw) <= 2000 && !strings.ContainsAny(raw, "\r\n\t")
}

func (s *Server) handleAppDirectory(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	pool := s.store.Pool()
	ctx := r.Context()
	if strings.HasSuffix(r.URL.Path, "/categories") {
		writeJSON(w, 200, appCategories)
		return
	}
	if chi.URLParam(r, "id") == "" {
		if r.Method == "POST" {
			var req struct {
				Name       string      `json:"name"`
				Category   string      `json:"category"`
				Kind       string      `json:"kind"`
				HostedCode *hostedCode `json:"hosted_code"`
			}
			if !decodeJSON(w, r, &req) {
				return
			}
			req.Name = strings.TrimSpace(req.Name)
			hosted := strings.HasSuffix(r.URL.Path, "/hosted")
			if req.Kind == "" {
				req.Kind = "miniapp"
			}
			if (!hosted && (req.HostedCode != nil || req.Kind != "miniapp")) || (hosted && (!validHostedCode(req.HostedCode) || !slices.Contains([]string{"miniapp", "game"}, req.Kind))) {
				writeError(w, 422, "invalid_code", hostedCodeError())
				return
			}
			if utf8.RuneCountInString(req.Name) < 3 || utf8.RuneCountInString(req.Name) > 34 || !slices.Contains(appCategories[req.Kind], req.Category) {
				writeError(w, 422, "invalid_app", "name 3-34 characters and category required")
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
			var n int
			if err = tx.QueryRow(ctx, `SELECT count(*) FROM oauth_apps WHERE owner_id=$1`, me).Scan(&n); err != nil {
				s.internalError(w, r, err)
				return
			}
			if n >= 20 {
				writeError(w, 409, "limit", "20 apps per owner")
				return
			}
			token, _ := randomToken("page_", 18)
			var id int64
			err = tx.QueryRow(ctx, `INSERT INTO oauth_apps(owner_id,name,client_id,redirect_uris,no_code) VALUES($1,$2,$3,'{}',true) RETURNING id`, me, req.Name, token).Scan(&id)
			if err == nil {
				code, _ := json.Marshal(req.HostedCode)
				_, err = tx.Exec(ctx, `INSERT INTO app_listings(app_id,kind,category,hosted_code) VALUES($1,$2,$3,NULLIF($4::jsonb,'null'))`, id, req.Kind, req.Category, code)
			}
			if err == nil {
				err = tx.Commit(ctx)
			}
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			writeJSON(w, 201, map[string]any{"id": id})
			return
		}
		view := r.URL.Query().Get("view")
		if view == "" {
			view = "catalog"
		}
		if !slices.Contains([]string{"catalog", "all", "owned", "managed", "invitations"}, view) {
			writeError(w, 422, "invalid_view", "invalid view")
			return
		}
		rows, err := pool.Query(ctx, `SELECT `+listingCols+` FROM oauth_apps a JOIN users u ON u.id=a.owner_id LEFT JOIN app_listings l ON l.app_id=a.id
 WHERE u.banned_at IS NULL AND (($2='catalog' AND l.published) OR ($2='all' AND (a.owner_id=$1 OR EXISTS(SELECT 1 FROM app_editors e WHERE e.app_id=a.id AND e.user_id=$1 AND e.accepted))) OR ($2='owned' AND a.owner_id=$1) OR ($2='managed' AND EXISTS(SELECT 1 FROM app_editors e WHERE e.app_id=a.id AND e.user_id=$1 AND e.accepted)) OR ($2='invitations' AND EXISTS(SELECT 1 FROM app_editors e WHERE e.app_id=a.id AND e.user_id=$1 AND NOT e.accepted)))
 AND ($3='' OR l.kind=$3) AND ($4='' OR l.category=$4) AND (strpos(lower(a.name||' '||COALESCE(l.description,'')),lower($5))>0) ORDER BY a.id DESC LIMIT 100`, me, view, r.URL.Query().Get("kind"), r.URL.Query().Get("category"), r.URL.Query().Get("q"))
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		out := []appListing{}
		for rows.Next() {
			a, e := readListing(rows)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			if view == "invitations" {
				a.Blocks = []appBlock{}
				a.LaunchURL = ""
				a.HostedCode = nil
			}
			out = append(out, a)
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": out})
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	a, err := readListing(pool.QueryRow(ctx, `SELECT `+listingCols+` FROM oauth_apps a JOIN users u ON u.id=a.owner_id LEFT JOIN app_listings l ON l.app_id=a.id WHERE a.id=$2 AND u.banned_at IS NULL`, me, id))
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "app not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	owner := a.OwnerID == me
	if strings.HasSuffix(r.URL.Path, "/invitation") {
		var req struct {
			Accept bool `json:"accept"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Accept {
			_, err = pool.Exec(ctx, `UPDATE app_editors SET accepted=true WHERE app_id=$1 AND user_id=$2`, id, me)
		} else {
			_, err = pool.Exec(ctx, `DELETE FROM app_editors WHERE app_id=$1 AND user_id=$2`, id, me)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	if strings.HasSuffix(r.URL.Path, "/editors") {
		if !owner {
			writeError(w, 403, "forbidden", "owner required")
			return
		}
		if r.Method == "GET" {
			rows, e := pool.Query(ctx, `SELECT e.user_id,u.username,e.accepted FROM app_editors e JOIN users u ON u.id=e.user_id WHERE app_id=$1 ORDER BY e.user_id`, id)
			if e != nil {
				s.internalError(w, r, e)
				return
			}
			defer rows.Close()
			out := []map[string]any{}
			for rows.Next() {
				var uid int64
				var name string
				var accepted bool
				if e = rows.Scan(&uid, &name, &accepted); e != nil {
					s.internalError(w, r, e)
					return
				}
				out = append(out, map[string]any{"user_id": uid, "username": name, "accepted": accepted})
			}
			if rows.Err() != nil {
				s.internalError(w, r, rows.Err())
				return
			}
			writeJSON(w, 200, map[string]any{"items": out})
			return
		}
		var req struct {
			Username string `json:"username"`
			Remove   bool   `json:"remove"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		var uid int64
		err = pool.QueryRow(ctx, `SELECT id FROM users WHERE username=$1 AND banned_at IS NULL`, strings.TrimPrefix(strings.TrimSpace(req.Username), "@")).Scan(&uid)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 404, "not_found", "user not found")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if uid == me {
			writeError(w, 422, "owner", "owner already has access")
			return
		}
		if req.Remove {
			_, err = pool.Exec(ctx, `DELETE FROM app_editors WHERE app_id=$1 AND user_id=$2`, id, uid)
		} else {
			_, err = pool.Exec(ctx, `INSERT INTO app_editors(app_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, id, uid)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	if r.Method == "GET" {
		if !owner && !a.Editor && !a.Published {
			writeError(w, 404, "not_found", "app not found")
			return
		}
		if strings.HasSuffix(r.URL.Path, "/content") {
			if a.HostedCode == nil {
				writeError(w, 404, "not_found", "hosted app not found")
				return
			}
			if len(a.HostedCode.Files) > 0 {
				v := viewerFrom(r.Context())
				if v.API || v.SID == "" {
					writeError(w, 403, "forbidden", "user session required")
					return
				}
				w.Header().Set("Cache-Control", "no-store")
				http.Redirect(w, r, s.hostedLaunchURL(id, v), http.StatusFound)
				return
			}
			serveHostedApp(w, a)
			return
		}
		writeJSON(w, 200, a)
		return
	}
	if !owner && !a.Editor {
		writeError(w, 403, "forbidden", "editor required")
		return
	}
	var req appListing
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Description = strings.TrimSpace(req.Description)
	if (a.HostedCode == nil) != (req.HostedCode == nil) || (req.HostedCode != nil && (!validHostedCode(req.HostedCode) || !slices.Contains([]string{"miniapp", "game"}, req.Kind))) {
		writeError(w, 422, "invalid_code", hostedCodeError())
		return
	}
	if !slices.Contains(appCategories[req.Kind], req.Category) || utf8.RuneCountInString(req.Description) > 3000 || len(req.Blocks) > 30 || (!a.NoCode && req.LaunchURL != "" && !validLaunch(req.LaunchURL)) || (!a.NoCode && req.Published && req.LaunchURL == "") {
		writeError(w, 422, "invalid_listing", "invalid category, description or HTTPS launch URL")
		return
	}
	if req.Published && !owner {
		writeError(w, 403, "forbidden", "only owner may publish; save a draft")
		return
	}
	if a.HostedCode != nil {
		req.LaunchURL = ""
		req.Blocks = nil
	} else if a.NoCode {
		req.LaunchURL = ""
		req.Kind = "miniapp"
		if !slices.Contains(appCategories["miniapp"], req.Category) {
			writeError(w, 422, "category", "invalid category")
			return
		}
	}
	for _, b := range req.Blocks {
		if !slices.Contains([]string{"text", "link"}, b.Kind) || utf8.RuneCountInString(b.Text) > 2000 || strings.TrimSpace(b.Text) == "" || (b.Kind == "link" && !validLaunch(b.URL)) {
			writeError(w, 422, "invalid_block", "text or HTTPS link required")
			return
		}
	}
	if req.Blocks == nil {
		req.Blocks = []appBlock{}
	}
	blocks, _ := json.Marshal(req.Blocks)
	code, _ := json.Marshal(req.HostedCode)
	tag, err := pool.Exec(ctx, `INSERT INTO app_listings(app_id,kind,category,description,launch_url,published,blocks) SELECT $1,$2,$3,$4,$5,$6,$7 WHERE $8=0
 ON CONFLICT(app_id) DO NOTHING`, id, req.Kind, req.Category, req.Description, req.LaunchURL, req.Published, blocks, req.Revision)
	if err == nil && req.Revision > 0 {
		tag, err = pool.Exec(ctx, `UPDATE app_listings SET kind=$2,category=$3,description=$4,launch_url=$5,published=$6,blocks=$7,revision=revision+1,updated_at=now(),hosted_code=NULLIF($9::jsonb,'null') WHERE app_id=$1 AND revision=$8`, id, req.Kind, req.Category, req.Description, req.LaunchURL, req.Published, blocks, req.Revision, code)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "conflict", "reload before saving")
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (s *Server) handleCommunityApps(w http.ResponseWriter, r *http.Request) {
	cid, ok := pathID(w, r, "cid")
	if !ok {
		return
	}
	me := userIDFrom(r.Context())
	ctx := r.Context()
	pool := s.store.Pool()
	c, err := s.store.CommunityByID(ctx, me, cid)
	if errors.Is(err, store.ErrNotFound) || (err == nil && (c.Hidden || (c.Visibility == "closed" && c.MyRole == ""))) {
		writeError(w, 404, "not_found", "community not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.Method == "GET" {
		rows, e := pool.Query(ctx, `SELECT a.id,a.name,l.description,l.launch_url FROM community_apps ca JOIN oauth_apps a ON a.id=ca.app_id JOIN app_listings l ON l.app_id=a.id JOIN users u ON u.id=a.owner_id WHERE ca.community_id=$1 AND l.published AND l.kind='plugin' AND u.banned_at IS NULL ORDER BY a.id`, cid)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		defer rows.Close()
		out := []map[string]any{}
		for rows.Next() {
			var id int64
			var name, description, launch string
			if e = rows.Scan(&id, &name, &description, &launch); e != nil {
				s.internalError(w, r, e)
				return
			}
			out = append(out, map[string]any{"id": id, "name": name, "description": description, "launch_url": launch})
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
		writeJSON(w, 200, map[string]any{"items": out, "can_manage": store.RoleAtLeast(c.MyRole, "admin")})
		return
	}
	if !store.RoleAtLeast(c.MyRole, "admin") {
		writeError(w, 403, "forbidden", "admin required")
		return
	}
	var req struct {
		AppID  int64 `json:"app_id"`
		Remove bool  `json:"remove"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Remove {
		_, err = pool.Exec(ctx, `DELETE FROM community_apps WHERE community_id=$1 AND app_id=$2`, cid, req.AppID)
	} else {
		tag, e := pool.Exec(ctx, `INSERT INTO community_apps(community_id,app_id) SELECT $1,app_id FROM app_listings WHERE app_id=$2 AND published AND kind='plugin' ON CONFLICT DO NOTHING`, cid, req.AppID)
		err = e
		if err == nil && tag.RowsAffected() == 0 {
			writeError(w, 409, "unavailable", "plugin unavailable or already installed")
			return
		}
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}
