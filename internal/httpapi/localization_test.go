package httpapi

import "testing"

func TestLocalizationReviewPublish(t *testing.T) {
	srv, admin, anna, bob, _ := setupWallet(t)
	_, err := srv.store.Pool().Exec(t.Context(), `INSERT INTO staff_access(user_id,permissions) VALUES($1,ARRAY['localization.edit']),($2,ARRAY['localization.publish'])`, anna.ID, bob.ID)
	if err != nil {
		t.Fatal(err)
	}
	path := p("/admin/localization/en/nav.feed")
	getText := func() string {
		return anna.req("GET", p("/localization/en"), nil, 200)["strings"].(map[string]any)["nav.feed"].(string)
	}
	if getText() != "Feed" {
		t.Fatal("missing fallback")
	}
	anna.req("GET", p("/admin/localization/en"), nil, 200)
	bob.req("GET", p("/admin/localization/en"), nil, 200)
	bob.req("PUT", path, map[string]any{"value": "No", "revision": 0}, 403)
	anna.req("PUT", path, map[string]any{"value": "News feed"}, 422)
	anna.req("PUT", path, map[string]any{"value": "<b>bad</b>", "revision": 0}, 422)
	anna.req("PUT", p("/admin/localization/en/support.ticket"), map[string]any{"value": "Missing parameter", "revision": 0}, 422)
	anna.req("PUT", path, map[string]any{"value": "News feed", "revision": 0}, 200)
	if getText() != "Feed" {
		t.Fatal("draft exposed publicly")
	}
	anna.req("POST", path+"/review", map[string]any{"revision": 1}, 403)
	bob.req("POST", path+"/publish", map[string]any{"revision": 1}, 409)
	bob.req("POST", path+"/review", map[string]any{"revision": 0}, 409)
	bob.req("POST", path+"/review", map[string]any{"revision": 1}, 200)
	anna.req("PUT", path, map[string]any{"value": "Stale", "revision": 0}, 409)
	bob.req("POST", path+"/publish", map[string]any{"revision": 1}, 200)
	if getText() != "News feed" {
		t.Fatal("published value missing")
	}
	anna.req("PUT", path, map[string]any{"value": "Latest news", "revision": 1}, 200)
	if getText() != "News feed" {
		t.Fatal("new draft replaced publication")
	}
	bob.req("POST", path+"/publish", map[string]any{"revision": 2}, 409)
	admin.req("POST", path+"/review", map[string]any{"revision": 2}, 200)
	admin.req("POST", path+"/publish", map[string]any{"revision": 2}, 200)
	if getText() != "Latest news" {
		t.Fatal("republication missing")
	}
	anna.req("PUT", p("/admin/localization/en/unknown"), map[string]any{"value": "x", "revision": 0}, 404)
	anna.req("GET", p("/localization/nope"), nil, 404)
	_, err = srv.store.Pool().Exec(t.Context(), `DELETE FROM staff_access WHERE user_id=$1`, anna.ID)
	if err != nil {
		t.Fatal(err)
	}
	anna.req("GET", p("/admin/localization/en"), nil, 403)
	anna.req("PUT", path, map[string]any{"value": "Revoked", "revision": 2}, 403)
}
