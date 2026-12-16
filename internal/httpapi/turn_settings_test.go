package httpapi

import (
	"slices"
	"testing"
)

func TestTURNSettings(t *testing.T) {
	s, admin, user, _, _ := setupWallet(t)
	t.Setenv("CALLS_TURN_URL", "")
	t.Setenv("CALLS_TURN_SECRET", "")
	secret := "test-turn-secret-123456789"
	body := map[string]any{"enabled": true, "turn_url": "turn:turn.example.org:3478?transport=udp", "stun_url": "stun:turn.example.org:3478", "secret": secret}
	user.req("PUT", p("/admin/turn"), body, 403)
	user.req("GET", p("/admin/turn"), nil, 403)
	admin.req("PUT", p("/admin/turn"), body, 204)
	c := admin.req("GET", p("/admin/turn"), nil, 200)
	if c["secret"] != nil || c["secret_set"] != true {
		t.Fatal(c)
	}
	body["secret"] = ""
	admin.req("PUT", p("/admin/turn"), body, 204)
	cfg, err := s.loadTURN(t.Context())
	if err != nil || cfg.Secret != secret {
		t.Fatal("secret not retained", err)
	}
	ice := user.req("GET", p("/calls/config"), nil, 200)
	if ice["relay_configured"] != true {
		t.Fatal(ice)
	}
	if len(ice["ice_servers"].([]any)) != 2 {
		t.Fatal("explicit UDP must not add another transport")
	}
	body["turn_url"] = "turn:turn.example.org:3478"
	admin.req("PUT", p("/admin/turn"), body, 204)
	ice = user.req("GET", p("/calls/config"), nil, 200)
	entries := ice["ice_servers"].([]any)
	if len(entries) != 3 {
		t.Fatal("missing STUN, default TURN or TCP fallback")
	}
	original, tcp := entries[1].(map[string]any), entries[2].(map[string]any)
	if original["urls"] != body["turn_url"] || tcp["urls"] != "turn:turn.example.org:3478?transport=tcp" ||
		original["username"] != tcp["username"] || original["credential"] == nil || original["credential"] != tcp["credential"] {
		t.Fatal("expected same temporary identity for both transports")
	}
	body["enabled"] = false
	admin.req("PUT", p("/admin/turn"), body, 204)
	ice = user.req("GET", p("/calls/config"), nil, 200)
	if ice["relay_configured"] != false {
		t.Fatal(ice)
	}
	body["turn_url"] = "https://invalid.example.org"
	admin.req("PUT", p("/admin/turn"), body, 422)
	var leaks int
	err = s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM audit_log WHERE details::text LIKE '%'||$1||'%'`, secret).Scan(&leaks)
	if err != nil || leaks != 0 {
		t.Fatal("audit secret leak", err)
	}
}

func TestICEValidation(t *testing.T) {
	for _, v := range []string{"https://host", "turn://host", "turn:host?secret=x", "turn:user@host", "turn:host/path"} {
		if validICE(v, true) {
			t.Fatal(v)
		}
	}
	for _, v := range []string{"turn:host:3478?transport=udp", "turns:host:5349?transport=tcp", "turn:[::1]:3478"} {
		if !validICE(v, true) {
			t.Fatal(v)
		}
	}
}

func TestCallRelayURLs(t *testing.T) {
	for _, raw := range []string{"turn:host", "turn:host:3478", "turn:[::1]:3478"} {
		if !slices.Equal(callRelayURLs(raw), []string{raw, raw + "?transport=tcp"}) {
			t.Errorf("missing TCP alternative for %q", raw)
		}
	}
	for _, raw := range []string{"turn:host:3478?transport=udp", "turn:host?transport=tcp", "turns:host:5349", "turns:host?transport=tcp"} {
		if !slices.Equal(callRelayURLs(raw), []string{raw}) {
			t.Errorf("unexpected change for %q", raw)
		}
	}
}
