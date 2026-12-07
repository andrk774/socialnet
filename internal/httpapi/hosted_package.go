package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const hostedMaxFiles = 1000

type hostedFile struct {
	Name    string `json:"name"`
	Content string `json:"content"`
}

// The decoded text quota is separate from JSON's worst-case escaping overhead.
func hostedMaxBytes() int {
	n, err := strconv.Atoi(os.Getenv("MINI_APP_MAX_MIB"))
	if err != nil || n < 1 || n > 64 {
		n = 20
	}
	return n * 1024 * 1024
}

func hostedCodeError() string {
	return fmt.Sprintf("Нужен HTML или пакет с HTML-точкой входа. До %d файлов и %d МиБ; имена файлов должны быть уникальными относительными путями.", hostedMaxFiles, hostedMaxBytes()/1024/1024)
}

func hostedMIME(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".html", ".htm":
		return "text/html; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".js", ".mjs":
		return "text/javascript; charset=utf-8"
	case ".json":
		return "application/json; charset=utf-8"
	case ".txt":
		return "text/plain; charset=utf-8"
	}
	return ""
}

func validHostedPath(name string) bool {
	if name == "" || len(name) > 240 || !utf8.ValidString(name) || strings.HasPrefix(name, "/") || path.Clean(name) != name || name == "." || name == ".." || strings.HasPrefix(name, "../") || strings.ContainsAny(name, `\?#%:`) {
		return false
	}
	for _, c := range name {
		if unicode.IsControl(c) {
			return false
		}
	}
	return hostedMIME(name) != ""
}

func validHostedCode(c *hostedCode) bool {
	if c == nil {
		return false
	}
	size := len(c.HTML) + len(c.CSS) + len(c.JS)
	if len(c.Files) == 0 {
		return c.Entry == "" && strings.TrimSpace(c.HTML) != "" && size <= hostedMaxBytes()
	}
	if len(c.Files) > hostedMaxFiles || c.HTML != "" || c.CSS != "" || c.JS != "" {
		return false
	}
	seen := map[string]bool{}
	entry := false
	for _, f := range c.Files {
		key := strings.ToLower(f.Name)
		if !validHostedPath(f.Name) || seen[key] {
			return false
		}
		seen[key] = true
		size += len(f.Content)
		if size > hostedMaxBytes() {
			return false
		}
		if f.Name == c.Entry && strings.HasPrefix(hostedMIME(f.Name), "text/html") && strings.TrimSpace(f.Content) != "" {
			entry = true
		}
	}
	return entry
}

func (s *Server) handleHostingLimits(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]int{"max_bytes": hostedMaxBytes(), "max_files": hostedMaxFiles})
}

// Only hosting writes receive a larger JSON envelope; other APIs retain 1 MiB.
func limitJSONBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := int64(1 << 20)
		parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/v1/app-directory/"), "/")
		if strings.HasPrefix(r.URL.Path, "/api/v1/app-directory/") {
			id, _ := strconv.ParseInt(parts[0], 10, 64)
			if (r.Method == "POST" && len(parts) == 1 && parts[0] == "hosted") || (id > 0 && ((r.Method == "PUT" && len(parts) == 1) || (r.Method == "POST" && len(parts) == 2 && parts[1] == "previews"))) {
				n = int64(hostedMaxBytes())*6 + (1 << 20)
			}
		}
		r.Body = http.MaxBytesReader(w, r.Body, n)
		next.ServeHTTP(w, r)
	})
}

func hostedHeaders(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Frame-Options", "SAMEORIGIN")
	h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
	h.Set("Content-Security-Policy", "sandbox allow-scripts allow-forms; default-src 'none'; script-src 'self' 'unsafe-inline' data: https:; style-src 'self' 'unsafe-inline' data: https:; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https:; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
}

// Asset URLs are capabilities. CORS permits opaque-origin ES modules, never
// credentials. Every HTML page retains CSP sandbox, including direct opens.
func serveHostedFile(w http.ResponseWriter, r *http.Request, c *hostedCode, name string) {
	hostedHeaders(w)
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Cross-Origin-Resource-Policy", "cross-origin")
	if validHostedPath(name) {
		for _, f := range c.Files {
			if f.Name == name {
				w.Header().Set("Content-Type", hostedMIME(name))
				_, _ = fmt.Fprint(w, f.Content)
				return
			}
		}
	}
	http.NotFound(w, r)
}

func hostedEntryURL(prefix string, c *hostedCode) string {
	// Escape each segment without changing the folder hierarchy.
	parts := strings.Split(c.Entry, "/")
	for i := range parts {
		parts[i] = url.PathEscape(parts[i])
	}
	return prefix + strings.Join(parts, "/")
}
