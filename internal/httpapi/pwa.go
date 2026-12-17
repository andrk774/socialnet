package httpapi

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"sort"
	"strings"

	"socialnet/web"
)

// buildServiceWorker подставляет в web/static/sw.js список файлов оболочки
// и версию (хеш их ETag): поменялся любой файл — поменялся и воркер.
func buildServiceWorker(static map[string]staticFile) []byte {
	tpl, ok := static["/static/sw.js"]
	if !ok {
		return nil
	}
	_, bundled := static["/static/app/bundle.js"]
	_, stylesBundled := static["/static/entry.css"]
	var assets []string
	for name := range static {
		// The bundle contains these modules; avoid downloading them twice.
		if bundled && name != "/static/app/bundle.js" && strings.HasPrefix(name, "/static/app/") {
			continue
		}
		// Skip the unbundled copies but keep independent styles such as Leaflet.
		if stylesBundled && strings.HasSuffix(name, ".css") &&
			strings.Contains(web.EntryStyles, `@import ".`+name+`";`) {
			continue
		}
		// The Arcade catalog owns explicit per-game downloads and removal.
		if strings.HasPrefix(name, "/static/games/") {
			continue
		}
		// Optional downloads, camera models and UI experiments are not the
		// offline shell. Fetch them only when the user opens those features.
		if strings.HasPrefix(name, "/static/downloads/") || strings.HasPrefix(name, "/static/call-effects/") ||
			strings.HasPrefix(name, "/static/ui-pilot/") || strings.HasPrefix(name, "/static/mail-examples/") {
			continue
		}
		if name == "/static/sw.js" || name == "/static/index.html" || strings.HasSuffix(name, "/LICENSE") ||
			strings.HasSuffix(name, "/VERSION") {
			continue
		}
		assets = append(assets, name)
	}
	sort.Strings(assets)
	h := sha256.New()
	h.Write(tpl.data)
	for _, a := range assets {
		h.Write([]byte(a + static[a].etag))
	}
	h.Write([]byte(static["/static/index.html"].etag))
	list, _ := json.Marshal(assets)
	out := bytes.Replace(tpl.data, []byte("__ASSETS__"), list, 1)
	return bytes.Replace(out, []byte("__VERSION__"), []byte(hex.EncodeToString(h.Sum(nil)[:6])), 1)
}

// handleServiceWorker: GET /sw.js — с корня сайта, чтобы управлять всеми страницами.
func (s *Server) handleServiceWorker(w http.ResponseWriter, r *http.Request) {
	if s.sw == nil {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "text/javascript; charset=utf-8")
	h.Set("Cache-Control", "no-cache") // браузер проверяет обновление при каждом заходе
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", s.pageCSP())
	_, _ = w.Write(s.sw)
}

func (s *Server) handleManifest(w http.ResponseWriter, r *http.Request) {
	f, ok := s.static["/static/manifest.webmanifest"]
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/manifest+json")
	w.Header().Set("Cache-Control", "no-cache")
	var manifest map[string]any
	if network, err := s.getDesign(r.Context(), false); err == nil && network.Revision > 0 && json.Unmarshal(f.data, &manifest) == nil {
		d := network.Design
		manifest["name"], manifest["short_name"] = d.Name, d.Name
		if d.Tagline != "" {
			manifest["description"] = d.Tagline
		}
		manifest["theme_color"] = map[string]string{"blue": "#216abe", "forest": "#087459", "plum": "#7142b4", "sunset": "#ae442a"}[d.Palette]
		_ = json.NewEncoder(w).Encode(manifest)
		return
	}
	_, _ = w.Write(f.data)
}
