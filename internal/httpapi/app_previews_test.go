package httpapi

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestAppPreviewLifecycle(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	a, b := register(t, ts, "previewowner"), register(t, ts, "previewstranger")
	code := map[string]string{"html": "<main id='test'>SNAPSHOT_ONE</main>", "css": "body{color:green}", "js": "document.body.dataset.ready='yes'"}
	id := idOf(a.req("POST", p("/app-directory/hosted"), map[string]any{"name": "Preview app", "kind": "miniapp", "category": "Инструменты", "hosted_code": code}, 201))
	path := p("/app-directory/%d/previews", id)
	b.req("POST", path, map[string]any{"code": code}, 404)
	b.req("GET", path, nil, 404)
	a.req("POST", path, map[string]any{"code": map[string]string{"html": " "}}, 422)
	a.req("POST", path, map[string]any{"code": map[string]string{"html": strings.Repeat("x", hostedMaxBytes()+1)}}, 422)
	preview := a.req("POST", path, map[string]any{"code": code}, 201)
	url := preview["url"].(string)
	pid := idOf(preview)
	fetch := func(url string, status int) string {
		t.Helper()
		res, err := http.Get(ts.URL + url)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		if res.StatusCode != status {
			t.Fatalf("status %d want %d: %s", res.StatusCode, status, body)
		}
		if status == 200 && (res.Header.Get("Cache-Control") != "no-store" || res.Header.Get("X-Robots-Tag") == "") {
			t.Fatal("missing preview headers")
		}
		if status == 200 && strings.HasSuffix(url, "/content") {
			csp := res.Header.Get("Content-Security-Policy")
			if !strings.Contains(csp, "sandbox allow-scripts") || strings.Contains(csp, "allow-same-origin") || !strings.Contains(csp, "connect-src 'self' https:") {
				t.Fatal("preview isolation missing")
			}
		}
		return string(body)
	}
	shell := fetch(url, 200)
	if !strings.Contains(shell, `sandbox="allow-scripts allow-forms"`) {
		t.Fatal("wrapper sandbox missing")
	}
	if !strings.Contains(fetch(url+"/content", 200), "SNAPSHOT_ONE") {
		t.Fatal("snapshot missing")
	}
	draft := a.req("GET", p("/app-directory/%d", id), nil, 200)
	if draft["published"] != false {
		t.Fatal("preview published app")
	}
	draft["hosted_code"] = map[string]string{"html": "CHANGED_DRAFT"}
	a.req("PUT", p("/app-directory/%d", id), draft, 200)
	if !strings.Contains(fetch(url+"/content", 200), "SNAPSHOT_ONE") {
		t.Fatal("snapshot changed with draft")
	}
	fetch(url+"x", 404)
	for i := 0; i < 4; i++ {
		a.req("POST", path, map[string]any{"code": code}, 201)
	}
	a.req("POST", path, map[string]any{"code": code}, 409)
	b.req("DELETE", path+fmt.Sprintf("/%d", pid), nil, 404)
	a.req("DELETE", path+fmt.Sprintf("/%d", pid), nil, 204)
	fetch(url, 404)
	fetch(url+"/content", 404)
	next := a.req("POST", path, map[string]any{"code": code}, 201)
	if _, err := srv.store.Pool().Exec(context.Background(), `UPDATE app_previews SET expires_at=now()-interval '1 second' WHERE id=$1`, idOf(next)); err != nil {
		t.Fatal(err)
	}
	fetch(next["url"].(string), 404)
	next = a.req("POST", path, map[string]any{"code": code}, 201)
	if _, err := srv.store.Pool().Exec(context.Background(), `UPDATE users SET banned_at=now() WHERE id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	fetch(next["url"].(string), 404)
	if _, err := srv.store.Pool().Exec(context.Background(), `UPDATE users SET banned_at=NULL WHERE id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	a.req("DELETE", p("/apps/%d", id), nil, 204)
	fetch(next["url"].(string), 404)
}
