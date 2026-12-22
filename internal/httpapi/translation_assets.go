package httpapi

import (
	"crypto/sha256"
	_ "embed"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"strings"
)

// The optional model directory is mounted read-only, outside static and the
// service-worker cache. No paths from user data or remote URLs are accepted.
//
//go:embed translation.sha256
var translationDigestList string

var translationHashes = func() map[string]string {
	m := map[string]string{}
	for _, row := range strings.Split(translationDigestList, "\n") {
		if digest, name, ok := strings.Cut(row, "  "); ok && len(digest) == 64 && name != "" {
			m[name] = digest
		}
	}
	return m
}()

func verifiedTranslationDir(dir string) string {
	if dir == "" || len(translationHashes) == 0 {
		return ""
	}
	for name, digest := range translationHashes {
		file, err := os.OpenInRoot(dir, name)
		if err != nil {
			return ""
		}
		hash := sha256.New()
		_, err = io.Copy(hash, file)
		closeErr := file.Close()
		if err != nil || closeErr != nil || fmt.Sprintf("%x", hash.Sum(nil)) != digest {
			return ""
		}
	}
	return dir
}

func (s *Server) handleTranslationAsset(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/static/language/")
	if name == "available.json" {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, 200, map[string]bool{"en_ru": s.translationDir != ""})
		return
	}
	digest, ok := translationHashes[name]
	if !ok || s.translationDir == "" {
		http.NotFound(w, r)
		return
	}
	file, err := os.OpenInRoot(s.translationDir, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer func() { _ = file.Close() }()
	mime := map[string]string{".js": "text/javascript", ".wasm": "application/wasm", ".onnx": "application/octet-stream", ".json": "application/json"}
	w.Header().Set("Content-Type", mime[path.Ext(name)])
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("ETag", `"`+digest+`"`)
	http.ServeContent(w, r, name, zeroTime, file)
}
