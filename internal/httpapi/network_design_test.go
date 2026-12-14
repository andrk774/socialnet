package httpapi

import "testing"

func TestNetworkDesign(t *testing.T) {
	_, admin, user, _, _ := setupWallet(t)
	path := p("/admin/network-design")
	original := admin.req("GET", path, nil, 200)
	if original["revision"] != float64(0) || original["previous"] != nil {
		t.Fatal(original)
	}
	user.req("GET", path, nil, 403)
	d := networkDesign{"Круг", "К", "Город и друзья", "forest", []string{"music", "photos"}, []string{"games", "market"}}
	req := map[string]any{"revision": 0, "design": d}
	user.req("PUT", path, req, 403)
	admin.req("PUT", path, map[string]any{"revision": 0, "revert": true}, 409)
	admin.req("PUT", path, map[string]any{"design": d}, 422)
	bad := d
	bad.Home = []string{"games"}
	admin.req("PUT", path, map[string]any{"revision": 0, "design": bad}, 422)
	result := admin.req("PUT", path, req, 200)
	if result["revision"] != float64(1) || result["previous"] == nil {
		t.Fatal(result)
	}
	admin.req("PUT", path, req, 409)
	manifest := user.req("GET", "/manifest.webmanifest", nil, 200)
	if manifest["name"] != "Круг" || manifest["theme_color"] != "#087459" {
		t.Fatal(manifest)
	}
	public := user.req("GET", p("/client-config"), nil, 200)["network"].(map[string]any)
	if public["previous"] != nil || public["design"].(map[string]any)["name"] != "Круг" {
		t.Fatal(public)
	}
	for _, url := range []string{"/games/rankings", "/market/cart", "/arcade/ranking"} {
		if res := user.req("GET", p(url), nil, 403); res["error"].(map[string]any)["code"] != "module_disabled" {
			t.Fatal(res)
		}
	}
	user.req("GET", p("/spoken"), nil, 200)
	restore := admin.req("PUT", path, map[string]any{"revision": 1, "revert": true}, 200)
	if restore["revision"] != float64(2) || restore["design"].(map[string]any)["name"] != "socialnet" {
		t.Fatal(restore)
	}
	user.req("GET", p("/market/cart"), nil, 200)
}

func TestDesignLimits(t *testing.T) {
	d := networkDesign{"Круг", "К", "", "forest", []string{}, []string{}}
	if !d.valid() {
		t.Fatal(d)
	}
	for _, disabled := range [][]string{nil, {"admin"}, {"dating", "dating"}, {"../friends"}} {
		d.Disabled = disabled
		if d.valid() {
			t.Fatal(disabled)
		}
	}
	d.Disabled = []string{}
	for _, home := range [][]string{nil, {"services", "services"}, {"music", "photos", "live", "photos", "booking", "dating", "hikes"}, {"https://invalid.test"}} {
		d.Home = home
		if d.valid() {
			t.Fatal(home)
		}
	}
}
