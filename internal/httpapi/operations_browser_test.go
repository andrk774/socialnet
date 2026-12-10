package httpapi

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"testing"
)

func TestOperationsBrowser(t *testing.T) {
	if os.Getenv("OPERATIONS_BROWSER") != "1" {
		t.Skip("set OPERATIONS_BROWSER=1 with Playwright installed")
	}
	node, err := exec.LookPath("node")
	if err != nil {
		t.Fatal(err)
	}
	ts, srv, _ := setupFull(t, 1000)
	owner := register(t, ts, "alice")
	guest := register(t, ts, "bob")
	if e := setTestRole(t, srv, owner.ID, "admin"); e != nil {
		t.Fatal(e)
	}
	cid := idOf(owner.req("POST", p("/communities"), map[string]any{"slug": "browser_team", "name": "Команда"}, 201))
	guest.req("POST", p("/communities/%d/join", cid), nil, 204)
	_, file, _, _ := runtime.Caller(0)
	cmd := exec.Command(node, filepath.Join(filepath.Dir(file), "../../web/e2e/operations.mjs"), ts.URL, strconv.FormatInt(cid, 10))
	cmd.Env = os.Environ()
	out, e := cmd.CombinedOutput()
	if e != nil {
		t.Fatalf("browser: %v\n%s", e, out)
	}
	t.Log(string(out))
}
