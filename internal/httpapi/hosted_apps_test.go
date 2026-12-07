package httpapi

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHostedAppIsolationHeaders(t *testing.T) {
	w := httptest.NewRecorder()
	serveHostedApp(w, appListing{Name: "<unsafe>", HostedCode: &hostedCode{HTML: "<main>Hello</main>", CSS: "body{color:green}", JS: "document.body.dataset.ok='yes'"}})
	csp := w.Header().Get("Content-Security-Policy")
	for _, part := range []string{"sandbox allow-scripts allow-forms;", "connect-src 'self' https:", "frame-src 'none'", "form-action 'none'", "frame-ancestors 'self'"} {
		if !strings.Contains(csp, part) {
			t.Fatal(csp)
		}
	}
	if strings.Contains(csp, "allow-same-origin") || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("unsafe document")
	}
	if strings.Contains(w.Body.String(), "<title><unsafe>") || !strings.Contains(w.Body.String(), "data:text/javascript;base64,") {
		t.Fatal("unsafe interpolation")
	}
	if validHostedCode(&hostedCode{HTML: " "}) || validHostedCode(&hostedCode{HTML: strings.Repeat("x", hostedMaxBytes()+1)}) || validHostedCode(nil) {
		t.Fatal("invalid code accepted")
	}
}

func TestHostedAppPermissions(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	source := map[string]string{"html": "<main id='out'>Ready</main>", "css": "body{color:green}", "js": "document.getElementById('out').textContent='Working'"}
	id := idOf(a.req("POST", p("/app-directory/hosted"), map[string]any{"name": "Calculator", "kind": "game", "category": "Головоломки", "hosted_code": source}, 201))
	path := p("/app-directory/%d", id)
	b.req("GET", path+"/content", nil, 404)
	draft := a.req("GET", path, nil, 200)
	if draft["hosted_code"] == nil {
		t.Fatal("code not stored")
	}
	content := func(c *tuser, status int) {
		t.Helper()
		req, _ := http.NewRequest("GET", c.base+path+"/content", nil)
		req.Header.Set("Authorization", "Bearer "+c.Token)
		r, e := c.http.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer r.Body.Close()
		body, _ := io.ReadAll(r.Body)
		if r.StatusCode != status {
			t.Fatalf("content status=%d body=%s", r.StatusCode, body)
		}
		if status == 200 && !strings.Contains(r.Header.Get("Content-Security-Policy"), "sandbox allow-scripts") {
			t.Fatal("missing sandbox")
		}
	}
	content(a, 200)
	launch := a.req("POST", path+"/launch", map[string]any{}, 200)
	url := launch["url"].(string)
	res, e := http.Get(ts.URL + url)
	if e != nil {
		t.Fatal(e)
	}
	res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatal("frame launch failed", res.StatusCode)
	}
	res, e = http.Get(ts.URL + url + "tampered")
	if e != nil {
		t.Fatal(e)
	}
	res.Body.Close()
	if res.StatusCode != 403 {
		t.Fatal("tampered ticket allowed")
	}
	b.req("PUT", path, draft, 403)
	draft["published"] = true
	a.req("PUT", path, draft, 200)
	content(b, 200)
	a.req("PUT", path, draft, 409)
	draft = a.req("GET", path, nil, 200)
	draft["hosted_code"] = nil
	a.req("PUT", path, draft, 422)
	draft["hosted_code"] = map[string]string{"html": strings.Repeat("x", hostedMaxBytes()+1)}
	a.req("PUT", path, draft, 422)
	draft["hosted_code"] = source
	draft["published"] = false
	a.req("PUT", path, draft, 200)
	content(b, 404)
	a.req("DELETE", p("/apps/%d", id), nil, 204)
	content(a, 404)
}
