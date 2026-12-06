package httpapi

import (
	"fmt"
	"strings"
	"testing"
)

func TestAccountLabelsTrustedMetadata(t *testing.T) {
	srv, admin, anna, bob, _ := setupWallet(t)
	path := p(fmt.Sprintf("/admin/users/%d/account-label", anna.ID))
	labels := p(fmt.Sprintf("/account-labels?ids=%d,%d", anna.ID, bob.ID))
	getKind := func() string {
		t.Helper()
		items := bob.req("GET", labels, nil, 200)["items"].([]any)
		for _, raw := range items {
			item := raw.(map[string]any)
			if item["id"] == float64(anna.ID) {
				return item["kind"].(string)
			}
		}
		t.Fatal("missing account")
		return ""
	}
	if got := getKind(); got != "" {
		t.Fatal(got)
	}
	// Neither an official-sounding name nor an ordinary user's request grants a mark.
	anna.req("PATCH", p("/users/me"), map[string]any{"first_name": "Команда SocialNet"}, 200)
	anna.req("PUT", path, map[string]any{"kind": "team"}, 403)
	if got := getKind(); got != "" {
		t.Fatal("name spoofed mark", got)
	}
	admin.req("PUT", path, map[string]any{"kind": "owner"}, 422)
	for _, kind := range []string{"team", "service", ""} {
		admin.req("PUT", path, map[string]any{"kind": kind}, 204)
		if got := getKind(); got != kind {
			t.Fatalf("%q != %q", got, kind)
		}
	}
	var role string
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT role FROM users WHERE id=$1`, anna.ID).Scan(&role); err != nil || role != "user" {
		t.Fatal("mark changed permissions", role, err)
	}
	bob.req("GET", p("/account-labels?ids="), nil, 422)
	bob.req("GET", p("/account-labels?ids=-1"), nil, 422)
	bob.req("GET", p("/account-labels?ids="+strings.Repeat("1,", 100)+"1"), nil, 422)
	admin.req("PUT", p("/admin/users/99999999/account-label"), map[string]any{"kind": "team"}, 404)
	admin.req("PUT", path, map[string]any{"kind": "team"}, 204)
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE users SET banned_at=now() WHERE id=$1`, anna.ID); err != nil {
		t.Fatal(err)
	}
	for _, raw := range bob.req("GET", labels, nil, 200)["items"].([]any) {
		if raw.(map[string]any)["id"] == float64(anna.ID) {
			t.Fatal("banned identity still visible")
		}
	}
	admin.req("PUT", path, map[string]any{"kind": "service"}, 404)
}
