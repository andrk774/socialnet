package httpapi

import (
	"os/exec"
	"testing"
)

func TestDropdowns(t *testing.T) {
	if exec.Command("node", "-e", "require('playwright')").Run() != nil {
		t.Skip("Playwright unavailable")
	}
	ts, srv, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bob"), register(t, ts, "carol")
	verifyEmail(t, srv, a, b, c)
	befriend(t, a, b)
	cmd := exec.Command("node", "../../web/e2e/dropdowns.cjs", ts.URL)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, out)
	}
	t.Log(string(out))
}
