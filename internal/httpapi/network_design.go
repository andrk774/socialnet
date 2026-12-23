package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type networkDesign struct {
	Name     string   `json:"name"`
	Mark     string   `json:"mark"`
	Tagline  string   `json:"tagline"`
	Palette  string   `json:"palette"`
	Home     []string `json:"home"`
	Disabled []string `json:"disabled"`
}
type publishedDesign struct {
	Revision int64          `json:"revision"`
	Design   networkDesign  `json:"design"`
	Previous *networkDesign `json:"previous,omitempty"`
}

var switchable = map[string]bool{"dating": true, "games": true, "spoken": true, "loyalty": true, "market": true, "booking": true, "forms": true, "clips": true}
var shortcuts = map[string]bool{"music": true, "videos": true, "photos": true, "studio": true, "communities": true, "hikes": true, "calls": true, "collections": true, "documents": true, "assistant": true, "live": true, "services": true}

func designText(s string, minLen, maxLen int) bool {
	n := utf8.RuneCountInString(s)
	return n >= minLen && n <= maxLen && s == strings.TrimSpace(s) && strings.IndexFunc(s, func(r rune) bool { return !unicode.IsPrint(r) }) < 0
}
func (d networkDesign) valid() bool {
	if !designText(d.Name, 1, 32) || !designText(d.Mark, 1, 2) || !designText(d.Tagline, 0, 120) || d.Disabled == nil || d.Home == nil || len(d.Home) > 6 {
		return false
	}
	switch d.Palette {
	case "blue", "forest", "plum", "sunset":
	default:
		return false
	}
	seen := map[string]bool{}
	for _, k := range d.Disabled {
		if !switchable[k] || seen[k] {
			return false
		}
		seen[k] = true
	}
	for _, k := range d.Home {
		if (!shortcuts[k] && !switchable[k]) || seen[k] {
			return false
		}
		seen[k] = true
	}
	return true
}

func (s *Server) getDesign(ctx context.Context, admin bool) (publishedDesign, error) {
	var out publishedDesign
	err := s.store.Pool().QueryRow(ctx, `SELECT revision,design,CASE WHEN $1 THEN previous END FROM network_design WHERE singleton`, admin).Scan(&out.Revision, &out.Design, &out.Previous)
	return out, err
}

func (s *Server) handleDesign(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodGet {
		v, err := s.getDesign(r.Context(), true)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, v)
		return
	}
	var req struct {
		Revision *int64         `json:"revision"`
		Design   *networkDesign `json:"design"`
		Revert   bool           `json:"revert"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Revision == nil || *req.Revision < 0 || (req.Design != nil) == req.Revert || (req.Design != nil && !req.Design.valid()) {
		writeError(w, 422, "validation", "Проверьте название, палитру и разделы главной страницы.")
		return
	}
	var out publishedDesign
	err := s.store.Pool().QueryRow(r.Context(), `
  UPDATE network_design SET previous=design, design=CASE WHEN $2 THEN previous ELSE $3::jsonb END,
      revision=revision+1
  WHERE singleton AND revision=$1 AND (NOT $2 OR previous IS NOT NULL)
  RETURNING revision,design,previous`, *req.Revision, req.Revert, req.Design).Scan(&out.Revision, &out.Design, &out.Previous)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "revision_conflict", "Данные изменились или предыдущая версия недоступна. Обновите настройки.")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, out)
}

// Restrict only dedicated module endpoints. Existing posts and user data remain intact.
func (s *Server) moduleEnabled(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key, _, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/api/v1/"), "/")
		if key == "arcade" {
			key = "games"
		}
		if switchable[key] {
			var disabled bool
			err := s.store.Pool().QueryRow(r.Context(), `SELECT (design->'disabled') ? $1 FROM network_design WHERE singleton`, key).Scan(&disabled)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			if disabled {
				writeError(w, 403, "module_disabled", "Администратор отключил этот раздел.")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
