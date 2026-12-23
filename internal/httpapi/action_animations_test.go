package httpapi

import (
	"os/exec"
	"reflect"
	"strconv"
	"testing"
)

func TestActionAnimations(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "alice"), register(t, ts, "bob")
	path := p("/users/me/animations")
	if code, _ := a.do("GET", path, "", nil); code != 401 {
		t.Fatalf("anonymous GET: %d", code)
	}
	initial := map[string]any{"heart": "classic", "bookmark": "classic", "cursor_trail": false, "cursor_style": "glow", "page_loader": "ring", "download": "ring", "carousel": "slide", "cart": "fly", "enabled": true, "messages": "lift", "receipts": "draw", "notifications": "swing", "friends": "pop", "subscriptions": "glow", "stories": "zoom", "music": "slide", "comments": "lift", "navigation": "glow", "gifts": "swing", "coins": "spin", "search": "scan", "revision": float64(0)}
	if got := a.req("GET", p("/users/me"), nil, 200)["animations"]; !reflect.DeepEqual(got, initial) {
		t.Fatalf("initial: %v", got)
	}
	for _, body := range []map[string]any{{}, {"heart": "rainbow"}, {"bookmark": "invalid", "heart": "off"}, {"heart": nil}, {"cursor_style": "dots"}, {"page_loader": "ribbons"}, {"download": "fast"}, {"carousel": "fly"}, {"cart": "fade"}, {"messages": "fast"}, {"receipts": "fast"}, {"notifications": "fast"}, {"friends": "fast"}, {"subscriptions": "fast"}, {"stories": "fast"}, {"music": "fast"}, {"comments": "fast"}, {"navigation": "fast"}, {"gifts": "fast"}, {"coins": "fast"}, {"search": "fast"}} {
		a.req("PATCH", path, body, 422)
	}
	a.req("PATCH", path, map[string]any{"user_id": b.ID, "bookmark": "off"}, 400)
	a.req("PATCH", path, map[string]any{"cursor_trail": "yes"}, 400)
	listener := wsConnect(t, ts, a)
	first := a.req("PATCH", path, map[string]any{"heart": "bubbles", "cursor_trail": true}, 200)
	event := waitEvent(t, listener, "action_animations")
	if event["user_id"] != float64(a.ID) || !reflect.DeepEqual(first, event["animations"]) || first["heart"] != "bubbles" || first["bookmark"] != "classic" || first["revision"] != float64(1) {
		t.Fatalf("first change: %v %v", first, event)
	}
	second := a.req("PATCH", path, map[string]any{"bookmark": "spark"}, 200)
	if second["cursor_trail"] != true || second["heart"] != "bubbles" || second["bookmark"] != "spark" || second["revision"] != float64(2) {
		t.Fatalf("partial patch: %v", second)
	}
	if got := a.req("GET", p("/users/me"), nil, 200)["animations"]; !reflect.DeepEqual(got, second) {
		t.Fatalf("reload: %v", got)
	}
	if got := b.req("GET", path, nil, 200); !reflect.DeepEqual(got, initial) {
		t.Fatalf("other account: %v", got)
	}
	if _, ok := b.req("GET", p("/users/%d", a.ID), nil, 200)["animations"]; ok {
		t.Fatal("public profile exposes preferences")
	}
	a.req("PATCH", path, map[string]any{"heart": "glow", "bookmark": "off"}, 200)
	if got := a.req("GET", path, nil, 200); got["heart"] != "glow" || got["bookmark"] != "off" || got["revision"] != float64(3) {
		t.Fatalf("reconnect: %v", got)
	}
	if got := a.req("PATCH", path, map[string]any{"cursor_trail": false}, 200); got["heart"] != "glow" || got["bookmark"] != "off" || got["cursor_trail"] != false {
		t.Fatalf("turn off trail: %v", got)
	}
	extra := a.req("PATCH", path, map[string]any{"cursor_style": "ribbons", "page_loader": "wave", "download": "bar", "carousel": "coverflow", "cart": "pulse"}, 200)
	if extra["heart"] != "glow" || extra["bookmark"] != "off" || extra["cursor_trail"] != false {
		t.Fatalf("previous preferences: %v", extra)
	}
	a.req("PATCH", path, map[string]any{"enabled": false, "messages": "pop", "coins": "off", "stories": "slide"}, 200)
	a.req("PATCH", path, map[string]any{"navigation": "off", "subscriptions": "lift", "receipts": "glow"}, 200)
	paused := a.req("PATCH", path, map[string]any{"cursor_trail": true}, 200)
	if paused["enabled"] != false || paused["messages"] != "pop" || paused["navigation"] != "off" || paused["coins"] != "off" || paused["stories"] != "slide" || paused["receipts"] != "glow" {
		t.Fatalf("preserve paused styles: %v", paused)
	}
	a.req("PATCH", path, map[string]any{"enabled": true}, 200)
	if other := b.req("GET", path, nil, 200); !reflect.DeepEqual(other, initial) {
		t.Fatal("shared effects across accounts")
	}
	if got := a.req("GET", p("/users/me"), nil, 200)["animations"].(map[string]any); got["enabled"] != true || got["subscriptions"] != "lift" || got["coins"] != "off" || got["cursor_style"] != "ribbons" || got["page_loader"] != "wave" || got["carousel"] != "coverflow" || got["cart"] != "pulse" || got["download"] != "bar" || got["cursor_trail"] != true {
		t.Fatalf("legacy client: %v", got)
	}
}

func TestActionAnimationsBrowser(t *testing.T) {
	if exec.Command("node", "-e", "require('playwright')").Run() != nil {
		t.Skip("Playwright unavailable")
	}
	ts, srv, _ := setupFull(t, 1000)
	a := register(t, ts, "alice")
	b := register(t, ts, "bob")
	verifyEmail(t, srv, a, b)
	a.req("POST", p("/posts"), map[string]any{"text": "Проверка анимации"}, 201)
	cmd := exec.Command("node", "../../web/e2e/action-animations.cjs", ts.URL, strconv.FormatInt(b.ID, 10))
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, out)
	}
	t.Log(string(out))
}
