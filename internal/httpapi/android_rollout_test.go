package httpapi

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"socialnet/internal/androidrelease"
)

func TestAndroidRollout(t *testing.T) {
	s, admin, anna, bob, reg := setupWallet(t)
	path := p("/admin/android-releases/release")
	health := p("/users/me/android-health")
	// Simulate an already checked local draft. APK inspection/signature and
	// scanning are exercised separately in androidrelease.
	dir := filepath.Join(s.cfg.AndroidReleasesDir, "pending")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	body := []byte("test apk data")
	sha := fmt.Sprintf("%x", sha256.Sum256(body))
	draft := androidrelease.Release{PackageName: androidrelease.Package, VersionCode: 42, VersionName: "1.2", Channel: "release", Signer: strings.Repeat("f", 64), SHA: sha, Size: int64(len(body)), MinSDK: 26}
	data, err := json.Marshal(draft)
	if err != nil {
		t.Fatal(err)
	}
	for file, contents := range map[string][]byte{sha + ".apk": body, "release.json": data} {
		if err = os.WriteFile(filepath.Join(dir, file), contents, 0600); err != nil {
			t.Fatal(err)
		}
	}
	check := func(method, name, bucket string, want int) {
		t.Helper()
		req, _ := http.NewRequest(method, admin.base+androidrelease.Prefix+name, nil)
		if bucket != "" {
			req.Header.Set("X-SocialNet-Rollout", bucket)
		}
		res, err := admin.http.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != want {
			t.Fatalf("%s %s bucket %s: %d want %d", method, name, bucket, res.StatusCode, want)
		}
	}
	publish := map[string]any{"sha256": sha, "percent": 101, "notes": "test"}
	admin.req("POST", path+"/publish", publish, 422)
	publish["percent"] = 10
	admin.req("POST", path+"/publish", publish, 200)
	check("GET", "release.json", "", 404)
	check("GET", "release.json", "9", 200)
	check("GET", "release.json", "10", 404)
	check("HEAD", "release.json", "-1", 404)
	check("GET", sha+".apk", "", 200)
	policy := map[string]any{"sha256": sha, "percent": 20, "revision": 1}
	anna.req("PUT", path+"/rollout", policy, 403)
	admin.req("PUT", path+"/rollout", policy, 204)
	admin.req("PUT", path+"/rollout", policy, 409)
	check("GET", "release.json", "10", 200)
	report := map[string]any{"channel": "release", "versionCode": 42, "status": "crash"}
	anna.req("POST", health, report, 422)
	report["consent"] = true
	report["channel"] = "debug"
	bob.req("POST", health, report, 204)
	report["channel"] = "release"
	report["versionCode"] = 41
	bob.req("POST", health, report, 204)
	report["versionCode"] = 42
	anna.req("POST", health, report, 204)
	anna.req("POST", health, report, 204)
	report["status"] = "ok"
	anna.req("POST", health, report, 204)
	status := func() map[string]any { return admin.req("GET", path, nil, 200)["rollout"].(map[string]any) }
	if p := status(); p["reports"] != float64(1) || p["crashes"] != float64(1) || p["paused"] != false {
		t.Fatal(p)
	}
	var reporters []*tuser
	for i := 2; i <= 19; i++ {
		u := reg(fmt.Sprintf("reporter%d", i))
		reporters = append(reporters, u)
		u.req("POST", health, report, 204)
	}
	report["status"] = "crash"
	bob.req("POST", health, report, 204)
	if p := status(); p["paused"] != false || p["reports"] != float64(20) {
		t.Fatal(p)
	}
	// Escalate three distinct accounts from healthy to crashed.
	for _, u := range reporters[:3] {
		u.req("POST", health, report, 204)
	}
	if p := status(); p["paused"] != true || p["crashes"] != float64(5) {
		t.Fatal(p)
	}
	check("GET", "release.json", "0", 404)
	check("HEAD", sha+".apk", "", 404)
	check("GET", sha+".apk", "", 404)
	policy["revision"] = 3
	policy["percent"] = 100
	admin.req("PUT", path+"/rollout", policy, 409)
	policy["resume"] = true
	admin.req("PUT", path+"/rollout", policy, 204)
	check("GET", "release.json", "", 200)
	if p := status(); p["paused"] != false || p["reports"] != float64(0) {
		t.Fatal(p)
	}
}
