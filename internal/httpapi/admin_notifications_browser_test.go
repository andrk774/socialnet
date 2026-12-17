package httpapi

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
)

func TestAdminNotificationsBrowser(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil || exec.Command(node, "-e", "require('playwright')").Run() != nil {
		t.Skip("node/playwright unavailable")
	}
	ts, srv, _ := setupFull(t, 1000)
	admin := register(t, ts, "admin")
	anna := register(t, ts, "anna")
	if _, err := srv.store.Pool().Exec(t.Context(), "UPDATE users SET city='Казань', profile_visibility='everyone' WHERE id=$1", anna.ID); err != nil {
		t.Fatal(err)
	}
	register(t, ts, "bob")
	if err := setTestRole(t, srv, admin.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() { defer close(done); srv.RunAdminNotificationsWorker(ctx) }()
	t.Cleanup(func() { cancel(); <-done })
	_, file, _, _ := runtime.Caller(0)
	cmd := exec.Command(node, filepath.Join(filepath.Dir(file), "../../web/e2e/admin-notifications.mjs"), ts.URL)
	cmd.Env = os.Environ()
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, out)
	}
	t.Log(string(out))
}
