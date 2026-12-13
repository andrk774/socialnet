package httpapi

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
)

func TestCommunityAdminBrowser(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node unavailable")
	}
	if exec.Command(node, "-e", "require('playwright')").Run() != nil {
		t.Skip("playwright unavailable")
	}
	ts, _, _ := setupFull(t, 1000)
	register(t, ts, "alice")
	register(t, ts, "bob")
	_, file, _, _ := runtime.Caller(0)
	script := filepath.Join(filepath.Dir(file), "../../web/e2e/communityadmin.mjs")
	cmd := exec.Command(node, script, ts.URL)
	cmd.Env = os.Environ()
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, out)
	}
	t.Log(string(out))
}

func TestFrontendCommunityTemplates(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil || exec.Command(node, "-e", "require('playwright')").Run() != nil {
		t.Skip("Playwright not installed")
	}
	ts, _, _ := setupFull(t, 1000)
	register(t, ts, "templatetest")
	_, file, _, _ := runtime.Caller(0)
	script := filepath.Join(filepath.Dir(file), "../../web/e2e/community-templates.cjs")
	out, err := exec.Command(node, script, ts.URL).CombinedOutput()
	if err != nil {
		t.Fatalf("community templates: %v\n%s", err, out)
	}
	t.Log(string(out))
}
