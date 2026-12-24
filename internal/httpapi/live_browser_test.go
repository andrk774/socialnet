package httpapi

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
)

func TestLiveBrowser(t *testing.T) {
	if os.Getenv("LIVE_BROWSER_TEST") != "1" {
		t.Skip("set LIVE_BROWSER_TEST=1 for camera/browser acceptance")
	}
	localCallRelay(t)
	ts, _, _ := setupFull(t, 1000)
	register(t, ts, "alice")
	register(t, ts, "bob")
	_, file, _, _ := runtime.Caller(0)
	cmd := exec.Command("node", filepath.Join(filepath.Dir(file), "../../web/e2e/live.mjs"), ts.URL)
	cmd.Env = os.Environ()
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("live browser: %v\n%s", err, out)
	}
	t.Log(string(out))
}
