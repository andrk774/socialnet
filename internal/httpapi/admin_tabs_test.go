package httpapi

import (
	"encoding/json"
	"os"
	"testing"
)

// Read-only requests for every admin tab. Runs against setupFull's disposable DB.
func TestAdminTabsRead(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	admin := register(t, ts, "paneladmin")
	if err := setTestRole(t, srv, admin.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	paths := []string{
		"/admin/site", "/admin/android-runtime", "/admin/ai", "/admin/smtp", "/admin/kubernetes",
		"/ads/settings", "/mod/ads/campaigns", "/admin/media-analytics?kind=video", "/admin/media-analytics?kind=audio",
		"/admin/live/health", "/admin/turn", "/admin/maps", "/admin/monetization?days=30",
		"/admin/tickets?status=&before=0&q=", "/admin/system", "/admin/stats", "/admin/audience?days=30",
		"/admin/users?limit=50&filter=all&q=", "/mod/reports?status=open&limit=50",
		"/notices?all=1", "/admin/security-events?limit=50", "/mod/alerts?limit=50", "/admin/audit?limit=50",
	}
	fixtures := map[string]any{}
	for _, path := range paths {
		t.Run(path, func(t *testing.T) {
			code, body := admin.do("GET", "/api/v1"+path, admin.Token, nil)
			if code != 200 {
				t.Fatalf("HTTP %d: %v", code, body)
			}
			fixtures[path] = body
		})
	}
	if file := os.Getenv("SOCIALNET_ADMIN_FIXTURES"); file != "" && !t.Failed() {
		body, err := json.MarshalIndent(fixtures, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, body, 0600); err != nil {
			t.Fatal(err)
		}
	}
}
