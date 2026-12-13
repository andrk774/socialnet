package httpapi

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"os"
	"os/exec"
	"testing"
)

func TestAndroidReleasePermissions(t *testing.T) {
	_, admin, regular, _, _ := setupWallet(t)
	t.Setenv("MANGO_ENV", "TEST")
	t.Setenv("MANGO_ANTIVIRUS_MODE", "disabled")
	path := "/api/v1/admin/android-releases/release"
	regular.req("GET", path, nil, 403)
	admin.req("GET", path, nil, 200)
	admin.req("GET", "/api/v1/admin/android-releases/invalid", nil, 422)
	regular.req("POST", path+"/publish", map[string]any{}, 403)
	admin.req("POST", path+"/publish", map[string]any{}, 400)
	for _, v := range []struct {
		token string
		want  int
	}{{"", 401}, {regular.Token, 403}, {admin.Token, 422}} {
		var b bytes.Buffer
		form := multipart.NewWriter(&b)
		part, _ := form.CreateFormFile("file", "socialnet.apk")
		_, _ = part.Write([]byte("invalid APK"))
		_ = form.Close()
		req, _ := http.NewRequest(http.MethodPost, admin.base+path+"/draft", &b)
		if v.token != "" {
			req.Header.Set("Authorization", "Bearer "+v.token)
		}
		req.Header.Set("Content-Type", form.FormDataContentType())
		res, err := admin.http.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != v.want {
			t.Fatalf("got %d want %d", res.StatusCode, v.want)
		}
	}
	for _, method := range []string{"GET", "HEAD"} {
		req, _ := http.NewRequest(method, admin.base+"/static/downloads/android/release.json", nil)
		res, err := admin.http.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 404 {
			t.Fatal(res.StatusCode)
		}
	}
}

func TestAndroidReleasesBrowser(t *testing.T) {
	dir := os.Getenv("TEST_ANDROID_APKS")
	if dir == "" {
		t.Skip("optional signed test fixtures")
	}
	_, admin, _, _, _ := setupWallet(t)
	t.Setenv("MANGO_ENV", "TEST")
	t.Setenv("MANGO_ANTIVIRUS_MODE", "disabled")
	cmd := exec.CommandContext(t.Context(), "node", "../../web/e2e/android-releases.mjs", admin.base, dir)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	} else {
		t.Log(string(out))
	}
}
