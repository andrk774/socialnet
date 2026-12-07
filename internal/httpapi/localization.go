package httpapi

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"socialnet/internal/i18n"
	"socialnet/internal/store"
)

type translationRow struct {
	Key               string     `json:"key"`
	Source            string     `json:"source"`
	Value             string     `json:"value"`
	Revision          int64      `json:"revision"`
	ReviewedRevision  int64      `json:"reviewed_revision"`
	PublishedRevision int64      `json:"published_revision"`
	PublishedValue    string     `json:"published_value"`
	UpdatedAt         *time.Time `json:"updated_at"`
}

func (s *Server) localization(staff bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		locale := chi.URLParam(r, "locale")
		if !i18n.Locale(locale) {
			writeError(w, 404, "not_found", "unsupported locale")
			return
		}
		rows, err := s.store.Pool().Query(r.Context(), `SELECT key,value,revision,reviewed_revision,published_revision,published_value,updated_at FROM ui_translations WHERE locale=$1`, locale)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		saved := map[string]translationRow{}
		for rows.Next() {
			var row translationRow
			var published *string
			if err = rows.Scan(&row.Key, &row.Value, &row.Revision, &row.ReviewedRevision, &row.PublishedRevision, &published, &row.UpdatedAt); err != nil {
				s.internalError(w, r, err)
				return
			}
			if published != nil {
				row.PublishedValue = *published
			}
			saved[row.Key] = row
		}
		if err = rows.Err(); err != nil {
			s.internalError(w, r, err)
			return
		}
		items := []translationRow{}
		strings := map[string]string{}
		for key, source := range i18n.Catalog {
			value := source[locale]
			if value == "" {
				value = source["ru"]
			}
			row, ok := saved[key]
			if !ok {
				row = translationRow{Key: key, Value: value}
			}
			row.Source = source["ru"]
			if row.PublishedRevision == 0 {
				row.PublishedValue = value
			}
			items = append(items, row)
			strings[key] = row.PublishedValue
		}
		if staff {
			sort.Slice(items, func(i, j int) bool { return items[i].Key < items[j].Key })
			actor := viewerFrom(r.Context())
			w.Header().Set("Cache-Control", "no-store")
			writeJSON(w, 200, map[string]any{"locale": locale, "items": items, "permissions": map[string]bool{"edit": actor.Can("localization.edit"), "publish": actor.Can("localization.publish")}})
			return
		}
		data, _ := json.Marshal(strings)
		version := fmt.Sprintf("%x", sha256.Sum256(data))
		w.Header().Set("Cache-Control", "public, max-age=60")
		w.Header().Set("ETag", `"`+version+`"`)
		if r.Header.Get("If-None-Match") == `"`+version+`"` {
			w.WriteHeader(304)
			return
		}
		writeJSON(w, 200, map[string]any{"locale": locale, "version": version, "strings": strings})
	}
}

func (s *Server) changeTranslation(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		locale, key := chi.URLParam(r, "locale"), chi.URLParam(r, "key")
		if _, ok := i18n.Catalog[key]; !ok || !i18n.Locale(locale) {
			writeError(w, 404, "not_found", "unknown locale or key")
			return
		}
		var req struct {
			Value    string `json:"value"`
			Revision *int64 `json:"revision"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Revision == nil || *req.Revision < 0 || (action == "edit" && !i18n.Valid(key, req.Value)) {
			writeError(w, 422, "validation", "revision required; text must be 1–4000 characters without HTML and preserve placeholders")
			return
		}
		tx, err := s.store.Pool().Begin(ctx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer func() { _ = tx.Rollback(ctx) }()
		if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "ui-translation:"+locale+":"+key); err != nil {
			s.internalError(w, r, err)
			return
		}
		var current, reviewed int64
		err = tx.QueryRow(ctx, `SELECT revision,reviewed_revision FROM ui_translations WHERE locale=$1 AND key=$2 FOR UPDATE`, locale, key).Scan(&current, &reviewed)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			s.internalError(w, r, err)
			return
		}
		if current != *req.Revision {
			writeError(w, 409, "version_conflict", "translation changed; reload before saving")
			return
		}
		uid := userIDFrom(ctx)
		switch action {
		case "edit":
			current++
			_, err = tx.Exec(ctx, `INSERT INTO ui_translations(locale,key,value,revision,updated_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(locale,key) DO UPDATE SET value=EXCLUDED.value,revision=EXCLUDED.revision,updated_by=EXCLUDED.updated_by,updated_at=now(),reviewed_revision=0,reviewed_by=NULL`, locale, key, req.Value, current, uid)
		case "review":
			if current == 0 {
				writeError(w, 409, "no_draft", "save a draft first")
				return
			}
			_, err = tx.Exec(ctx, `UPDATE ui_translations SET reviewed_revision=revision,reviewed_by=$3 WHERE locale=$1 AND key=$2`, locale, key, uid)
		case "publish":
			if current == 0 || reviewed != current {
				writeError(w, 409, "review_required", "review the current revision before publishing")
				return
			}
			_, err = tx.Exec(ctx, `UPDATE ui_translations SET published_revision=revision,published_value=value,published_by=$3,published_at=now() WHERE locale=$1 AND key=$2`, locale, key, uid)
		}
		if err == nil {
			details, _ := json.Marshal(map[string]any{"locale": locale, "key": key, "revision": current})
			err = s.store.AppendAuditTx(ctx, tx, store.AuditEntry{ActorID: uid, ActorRole: viewerFrom(ctx).Role, Action: "localization." + action, Target: r.URL.Path, Details: details, Status: 200, IP: clientIP(r), UserAgent: r.UserAgent()})
		}
		if err == nil {
			err = tx.Commit(ctx)
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"revision": current})
	}
}
