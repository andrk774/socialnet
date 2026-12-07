package httpapi

import "testing"

func TestAppDirectoryPermissions(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	id := idOf(a.req("POST", p("/app-directory/nocode"), map[string]any{"name": "My page", "category": "Образование"}, 201))
	path := p("/app-directory/%d", id)
	b.req("GET", path, nil, 404)
	draft := a.req("GET", path, nil, 200)
	draft["blocks"] = []map[string]any{{"kind": "link", "text": "Unsafe", "url": "javascript:alert(1)"}}
	a.req("PUT", path, draft, 422)
	draft["blocks"] = []map[string]any{{"kind": "text", "text": "Hello"}, {"kind": "link", "text": "Example", "url": "https://example.com"}}
	b.req("PUT", path, draft, 403)
	a.req("PUT", path, draft, 200)
	a.req("PUT", path, draft, 409)
	a.req("POST", path+"/editors", map[string]any{"username": "bob"}, 200)
	if len(items(b.req("GET", p("/app-directory?view=invitations"), nil, 200))) != 1 {
		t.Fatal("missing invitation")
	}
	b.req("GET", path, nil, 404)
	b.req("POST", path+"/invitation", map[string]any{"accept": true}, 200)
	draft = b.req("GET", path, nil, 200)
	draft["description"] = "Edited by Bob"
	b.req("PUT", path, draft, 200)
	b.req("GET", p("/apps/%d", id), nil, 404)
	draft = b.req("GET", path, nil, 200)
	draft["published"] = true
	b.req("PUT", path, draft, 403)
	a.req("PUT", path, draft, 200)
	b.req("GET", path, nil, 200)
	if len(items(b.req("GET", p("/app-directory?view=catalog&kind=miniapp"), nil, 200))) != 1 {
		t.Fatal("catalog missing page")
	}
	a.req("POST", path+"/editors", map[string]any{"username": "bob", "remove": true}, 200)
	draft = b.req("GET", path, nil, 200)
	draft["published"] = false
	b.req("PUT", path, draft, 403)
	a.req("PUT", path, draft, 200)
	b.req("GET", path, nil, 404)
	a.req("PATCH", p("/apps/%d", id), map[string]any{"redirect_uris": []string{"https://example.com/cb"}}, 422)

	app := idOf(a.req("POST", p("/apps"), map[string]any{"name": "Plugin", "redirect_uris": []string{"https://example.com/cb"}}, 201))
	plug := a.req("GET", p("/app-directory/%d", app), nil, 200)
	if len(items(a.req("GET", p("/app-directory?view=all"), nil, 200))) != 2 {
		t.Fatal("all apps must include unconfigured OAuth applications")
	}
	if len(items(b.req("GET", p("/app-directory?view=all"), nil, 200))) != 0 {
		t.Fatal("all apps exposed another user's applications")
	}
	plug["kind"] = "plugin"
	plug["category"] = "Чат-боты"
	plug["published"] = true
	plug["launch_url"] = "https://example.com/plugin"
	a.req("PUT", p("/app-directory/%d", app), plug, 200)
	cid := idOf(a.req("POST", p("/communities"), map[string]any{"name": "Plugin group", "slug": "plugin_group"}, 201))
	b.req("POST", p("/communities/%d/apps", cid), map[string]any{"app_id": app}, 403)
	a.req("POST", p("/communities/%d/apps", cid), map[string]any{"app_id": app}, 200)
	if len(items(b.req("GET", p("/communities/%d/apps", cid), nil, 200))) != 1 {
		t.Fatal("plugin missing")
	}
	a.req("DELETE", p("/apps/%d", app), nil, 204)
	if len(items(b.req("GET", p("/communities/%d/apps", cid), nil, 200))) != 0 {
		t.Fatal("deleted plugin remained")
	}
}
