package httpapi

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func packageFixture() *hostedCode {
	return &hostedCode{Entry: "index.html", Files: []hostedFile{
		{"index.html", `<link rel="stylesheet" href="css/style.css"><script type="module" src="js/app.js"></script><a href="help.html">Help</a>`},
		{"help.html", "<p>Help</p>"}, {"css/style.css", "body{color:green}"},
		{"js/app.js", `import {sum} from './math.mjs';document.body.dataset.sum=sum(12,3)`},
		{"js/math.mjs", "export const sum=(a,b)=>a+b"},
	}}
}

func TestHostedPackageValidation(t *testing.T) {
	t.Setenv("MINI_APP_MAX_MIB", "1")
	if !validHostedCode(packageFixture()) || !validHostedCode(&hostedCode{HTML: strings.Repeat("x", 300*1024)}) {
		t.Fatal("multiple files or >256 KiB rejected")
	}
	for _, name := range []string{"../x.js", "/x.js", "a/../../x.js", "a//x.js", "a/./x.js", `a\x.js`, "a%2fx.js", "x.js?token=1", "x.php", "x.js\n"} {
		if validHostedPath(name) {
			t.Fatal(name)
		}
	}
	for _, mutate := range []func(*hostedCode){
		func(c *hostedCode) { c.Entry = "missing.html" }, func(c *hostedCode) { c.Entry = "js/app.js" },
		func(c *hostedCode) { c.Files = append(c.Files, hostedFile{"INDEX.html", "duplicate"}) },
		func(c *hostedCode) { c.Files[0].Content = strings.Repeat("x", hostedMaxBytes()+1) },
		func(c *hostedCode) { c.HTML = "ambiguous legacy code" },
	} {
		c := packageFixture()
		mutate(c)
		if validHostedCode(c) {
			t.Fatal("invalid package accepted")
		}
	}
	w := httptest.NewRecorder()
	serveHostedFile(w, httptest.NewRequest("GET", "/js/app.js", nil), packageFixture(), "js/app.js")
	if w.Code != 200 || w.Header().Get("Access-Control-Allow-Origin") != "*" || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") || w.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Fatal(w.Result())
	}
	w = httptest.NewRecorder()
	serveHostedFile(w, httptest.NewRequest("GET", "/missing.js", nil), packageFixture(), "missing.js")
	if w.Code != 404 {
		t.Fatal(w.Code)
	}
}

func TestHostedPackageHTTP(t *testing.T) {
	t.Setenv("MINI_APP_MAX_MIB", "2")
	ts, srv, _ := setupFull(t, 1000)
	a := register(t, ts, "packageowner")
	c := packageFixture()
	c.Files = append(c.Files, hostedFile{"large.txt", strings.Repeat("x", 1100*1024)})
	id := idOf(a.req("POST", p("/app-directory/hosted"), map[string]any{"name": "Package test", "kind": "miniapp", "category": "Инструменты", "hosted_code": c}, 201))
	fetch := func(url string, status int) string {
		t.Helper()
		res, err := http.Get(ts.URL + url)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		if res.StatusCode != status {
			t.Fatalf("%s: %d want %d: %.200s", url, res.StatusCode, status, b)
		}
		return string(b)
	}
	launch := a.req("POST", p("/app-directory/%d/launch", id), nil, 200)
	launchURL, _ := url.Parse(launch["url"].(string))
	assetURL := fmt.Sprintf("/mini-app-files/%d/%s/js/math.mjs", id, launchURL.Query().Get("ticket"))
	fetch(assetURL, 200)
	req, _ := http.NewRequest("GET", ts.URL+p("/app-directory/%d/content", id), nil)
	req.Header.Set("Authorization", "Bearer "+a.Token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 200 || !strings.Contains(res.Header.Get("Content-Security-Policy"), "sandbox allow-scripts") {
		t.Fatal("authenticated content redirect failed")
	}
	if !strings.Contains(fetch(launch["url"].(string), 200), "js/app.js") {
		t.Fatal("entry missing")
	}
	preview := a.req("POST", p("/app-directory/%d/previews", id), map[string]any{"code": c}, 201)
	url := preview["url"].(string)
	fetch(url+"/content", 200)
	if fetch(url+"/files/js/math.mjs", 200) != "export const sum=(a,b)=>a+b" {
		t.Fatal("wrong asset")
	}
	fetch(url+"/files/absent.js", 404)
	// A secondary HTML page must not accidentally be rendered as the wrapper.
	if fetch(url+"/files/help.html", 200) != "<p>Help</p>" {
		t.Fatal("wrong HTML asset")
	}
	draft := a.req("GET", p("/app-directory/%d", id), nil, 200)
	draft["hosted_code"] = c
	a.req("PUT", p("/app-directory/%d", id), draft, 200)
	a.req("DELETE", p("/app-directory/%d/previews/%d", id, idOf(preview)), nil, 204)
	fetch(url+"/files/js/app.js", 404)
	if _, err = srv.store.Pool().Exec(context.Background(), `UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	fetch(assetURL, 403)
}
