package httpapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"socialnet/internal/androidruntime"
	"socialnet/internal/config"
	"strings"
	"testing"
)

func TestAndroidSettingsAdminAndKVM(t *testing.T) {
	s, admin, user, _, _ := setupWallet(t)
	user.req("GET", p("/admin/android-runtime"), nil, 403)
	user.req("PUT", p("/admin/android-runtime"), map[string]bool{"enabled": true, "root_enabled": true}, 403)
	if got := admin.req("GET", p("/admin/android-runtime"), nil, 200); got["ready"] != false {
		t.Fatal("unconfigured runtime ready")
	}
	admin.req("PUT", p("/admin/android-runtime"), map[string]bool{"enabled": true}, 409)
	kvm, root := false, false
	provider := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		roots := "[]"
		if root {
			roots = `["1"]`
		}
		fmt.Fprintf(w, `{"available":%t,"kvm":{"available":%t,"reason":"device_unavailable"},"root_apps":%s,"max_sessions":1}`, kvm, kvm, roots)
	}))
	defer provider.Close()
	old := runtimeHTTP
	runtimeHTTP = provider.Client()
	t.Cleanup(func() { runtimeHTTP = old })
	s.cfg.AndroidRuntime = config.AndroidRuntime{URL: provider.URL, Key: strings.Repeat("k", 32), AppIDs: "1"}
	admin.req("PUT", p("/admin/android-runtime"), map[string]bool{"enabled": true}, 409)
	kvm = true
	admin.req("PUT", p("/admin/android-runtime"), map[string]bool{"enabled": true, "root_enabled": true}, 409)
	root = true
	admin.req("PUT", p("/admin/android-runtime"), map[string]bool{"enabled": true, "root_enabled": true}, 204)
	if got := admin.req("GET", p("/admin/android-runtime"), nil, 200); got["root_enabled"] != true || got["ready"] != true {
		t.Fatal("settings not persisted")
	}
	kvm = false
	// Disabling remains possible even when the worker goes offline.
	admin.req("PUT", p("/admin/android-runtime"), map[string]bool{"enabled": false, "root_enabled": false}, 204)
}

func TestAndroidRootPolicy(t *testing.T) {
	c := androidruntime.Capabilities{Available: true, KVM: androidruntime.KVMStatus{Available: true}, RootApps: []string{"1"}}
	for _, tt := range []struct {
		name string
		p    androidPolicy
		id   string
		want bool
	}{
		{"ordinary user allowed", androidPolicy{true, true}, "1", true},
		{"root disabled", androidPolicy{true, false}, "1", false},
		{"runtime disabled", androidPolicy{false, true}, "1", false},
		{"unapproved app", androidPolicy{true, true}, "2", false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if rootAvailable(tt.p, c, tt.id) != tt.want {
				t.Fatal("incorrect root policy")
			}
		})
	}
	c.KVM.Available = false
	if rootAvailable(androidPolicy{true, true}, c, "1") {
		t.Fatal("root without KVM")
	}
}
