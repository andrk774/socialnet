package httpapi

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

type appPreview struct {
	ID      int64     `json:"id"`
	Created time.Time `json:"created_at"`
	Expires time.Time `json:"expires_at"`
	URL     string    `json:"url,omitempty"`
}

// A preview is an immutable, time-limited snapshot, never a publication.
// Only the capability hash is stored; it carries no user/session identity.
func (s *Server) handleAppPreviews(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	v := viewerFrom(r.Context())
	if v.API || v.SID == "" {
		writeError(w, 403, "forbidden", "user session required")
		return
	}
	ctx := r.Context()
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialize creation per app to enforce the snapshot quota atomically.
	a, err := readListing(tx.QueryRow(ctx, `SELECT `+listingCols+` FROM oauth_apps a JOIN users u ON u.id=a.owner_id LEFT JOIN app_listings l ON l.app_id=a.id WHERE a.id=$2 AND u.banned_at IS NULL FOR UPDATE OF a`, v.ID, id))
	if err != nil || a.HostedCode == nil || (a.OwnerID != v.ID && !a.Editor) {
		writeError(w, 404, "not_found", "app not found")
		return
	}
	if _, err = tx.Exec(ctx, `DELETE FROM app_previews WHERE app_id=$1 AND expires_at<=now()`, id); err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.Method == http.MethodDelete {
		pid, valid := pathID(w, r, "preview")
		if !valid {
			return
		}
		tag, e := tx.Exec(ctx, `DELETE FROM app_previews WHERE id=$1 AND app_id=$2`, pid, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if tag.RowsAffected() == 0 {
			writeError(w, 404, "not_found", "preview not found")
			return
		}
		if e = tx.Commit(ctx); e != nil {
			s.internalError(w, r, e)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method == http.MethodGet {
		rows, e := tx.Query(ctx, `SELECT id,created_at,expires_at FROM app_previews WHERE app_id=$1 ORDER BY created_at DESC`, id)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		items := []appPreview{}
		for rows.Next() {
			var p appPreview
			if e = rows.Scan(&p.ID, &p.Created, &p.Expires); e != nil {
				rows.Close()
				s.internalError(w, r, e)
				return
			}
			items = append(items, p)
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if e = tx.Commit(ctx); e != nil {
			s.internalError(w, r, e)
			return
		}
		writeJSON(w, 200, map[string]any{"items": items})
		return
	}
	var req struct {
		Code *hostedCode `json:"code"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validHostedCode(req.Code) {
		writeError(w, 422, "invalid_code", hostedCodeError())
		return
	}
	var count int
	if err = tx.QueryRow(ctx, `SELECT count(*) FROM app_previews WHERE app_id=$1`, id).Scan(&count); err != nil {
		s.internalError(w, r, err)
		return
	}
	if count >= 5 {
		writeError(w, 409, "preview_limit", "Отзовите одну из пяти действующих ссылок перед созданием новой.")
		return
	}
	random := make([]byte, 32)
	if _, err = rand.Read(random); err != nil {
		s.internalError(w, r, err)
		return
	}
	token := base64.RawURLEncoding.EncodeToString(random)
	hash := sha256.Sum256([]byte(token))
	code, _ := json.Marshal(req.Code)
	var p appPreview
	err = tx.QueryRow(ctx, `INSERT INTO app_previews(app_id,token_hash,name,code,expires_at) VALUES($1,$2,$3,$4,now()+interval '7 days') RETURNING id,created_at,expires_at`, id, hash[:], a.Name, code).Scan(&p.ID, &p.Created, &p.Expires)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	p.URL = "/mini-app-preview/" + token
	writeJSON(w, 201, p)
}

func (s *Server) handleAppPreviewPage(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Robots-Tag", "noindex, nofollow, noarchive")
	h.Set("X-Content-Type-Options", "nosniff")
	token := chi.URLParam(r, "token")
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(raw) != 32 || base64.RawURLEncoding.EncodeToString(raw) != token {
		http.NotFound(w, r)
		return
	}
	hash := sha256.Sum256([]byte(token))
	var a appListing
	var code []byte
	var expires time.Time
	err = s.store.Pool().QueryRow(r.Context(), `SELECT p.name,p.code,p.expires_at FROM app_previews p JOIN oauth_apps a ON a.id=p.app_id JOIN users u ON u.id=a.owner_id WHERE p.token_hash=$1 AND p.expires_at>now() AND u.banned_at IS NULL`, hash[:]).Scan(&a.Name, &code, &expires)
	if err != nil || json.Unmarshal(code, &a.HostedCode) != nil || !validHostedCode(a.HostedCode) {
		http.NotFound(w, r)
		return
	}
	if strings.Contains(r.URL.Path, "/files/") {
		serveHostedFile(w, r, a.HostedCode, chi.URLParam(r, "*"))
		return
	}
	if strings.HasSuffix(r.URL.Path, "/content") {
		if len(a.HostedCode.Files) > 0 {
			// #nosec G710 -- redirect is a fixed same-origin prefix plus a validated capability and individually escaped path segments.
			http.Redirect(w, r, hostedEntryURL("/mini-app-preview/"+token+"/files/", a.HostedCode), http.StatusFound)
			return
		}
		serveHostedApp(w, a)
		return
	}
	servePreviewShell(w, a.Name, "/mini-app-preview/"+token+"/content", expires)
}

func servePreviewShell(w http.ResponseWriter, name, source string, expires time.Time) {
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Предпросмотр · %s</title><style>*{box-sizing:border-box}body{margin:0;background:#f3f6fb;color:#18304b;font:16px system-ui;height:100dvh;display:flex;flex-direction:column}header{padding:16px 24px;background:white;border-bottom:1px solid #dce4ef}h1{font-size:20px;margin:6px 0}p{font-size:14px;margin:6px 0;color:#58677c}small{color:#1677ef}iframe{flex:1;width:100%%;min-height:320px;border:0;background:white}a{color:#1677ef}@media(max-width:480px){header{padding:12px 16px}}</style><header><small>SOCIALNET · ТЕСТОВАЯ ВЕРСИЯ</small><h1>%s</h1><p>Приложение разработчика. Доступ к аккаунту не предоставляется. Ссылка действует до %s UTC.</p><a href="/developers?tab=apps">Кабинет разработчика</a></header><iframe src="%s" title="Предпросмотр приложения" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"></iframe></html>`, html.EscapeString(name), html.EscapeString(name), expires.UTC().Format("02.01.2006 15:04"), html.EscapeString(source))
}
