package httpapi

import (
	"context"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestTranslationAsset(t *testing.T) {
	dir := t.TempDir()
	if len(translationHashes) != 9 {
		t.Fatal("wrong model manifest")
	}
	for name := range translationHashes {
		f := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(f), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(f, []byte("altered"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if verifiedTranslationDir(dir) != "" {
		t.Fatal("accepted modified assets")
	}
	for _, tc := range []struct {
		root, name string
		status     int
	}{
		{"", "available.json", 200}, {"", "transformers.min.js", 404}, {dir, "lib.json", 404}, {dir, "../config.json", 404},
	} {
		s := &Server{translationDir: tc.root}
		w := httptest.NewRecorder()
		s.handleTranslationAsset(w, httptest.NewRequest("GET", "/static/language/"+tc.name, nil))
		if w.Code != tc.status || (tc.status == 200 && !strings.Contains(w.Body.String(), `"en_ru":false`)) {
			t.Errorf("%s: %d %s", tc.name, w.Code, w.Body.String())
		}
	}
}
func TestRealCaptionTranslation(t *testing.T) {
	if os.Getenv("TEST_LOCAL_CAPTIONS") != "1" {
		t.Skip("requires model pack and Chromium")
	}
	ts := setup(t, 1000)
	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", "../../web/tools/test-local-captions.cjs", ts.URL)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("local captions %v: %.1300s", err, out)
	}
	t.Logf("%.400s", out)
}
