package httpapi

import (
	"encoding/json"
	"testing"

	"socialnet/internal/store"
)

func TestPublicProfileBoundaryCredentials(t *testing.T) {
	// The account record itself should never serialize authentication material,
	// even if a future handler accidentally embeds it instead of a UserCard.
	data, err := json.Marshal(store.User{
		PasswordHash: "fixture", TOTPSecretEnc: []byte("fixture"), TOTPLastStep: 42,
	})
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(data, &fields); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"PasswordHash", "password_hash", "TOTPSecretEnc", "totp_secret_enc", "TOTPLastStep", "totp_last_step"} {
		if _, ok := fields[name]; ok {
			t.Errorf("account JSON includes %s", name)
		}
	}
}

func TestPublicProfileBoundary(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	owner := register(t, ts, "contact")
	viewer := register(t, ts, "reader")
	adminCard := p("/admin/users/%d", owner.ID)

	if code, _ := newClient(t, ts.URL).do("GET", adminCard, "", nil); code != 401 {
		t.Fatalf("anonymous admin card status %d, want 401", code)
	}
	viewer.req("GET", adminCard, nil, 403)
	if err := srv.store.BootstrapStaff(t.Context(), viewer.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	card := viewer.req("GET", adminCard, nil, 200)
	if card["email"] != "contact@example.com" {
		t.Fatal("authorized staff did not receive the administrative card")
	}
	if err := srv.store.BootstrapStaff(t.Context(), viewer.ID, "support"); err != nil {
		t.Fatal(err)
	}
	// The same live session must honor revocation of users.read immediately.
	viewer.req("GET", adminCard, nil, 403)

	checkSearch := func(visible bool) {
		t.Helper()
		for _, mode := range []string{"users", "quick", "all"} {
			body := viewer.req("GET", p("/search?q=contact&type=%s", mode), nil, 200)
			key := "users"
			if mode == "users" {
				key = "items"
			}
			rows, ok := body[key].([]any)
			if !ok {
				t.Fatalf("%s search did not return a list", mode)
			}
			if !visible {
				if len(rows) != 0 {
					t.Fatalf("%s search returned an opted-out account", mode)
				}
				continue
			}
			if len(rows) != 1 {
				t.Fatalf("%s search returned %d cards, want 1", mode, len(rows))
			}
			result := rows[0].(map[string]any)
			if result["id"] != float64(owner.ID) || result["username"] != owner.Username {
				t.Fatalf("%s search returned the wrong account", mode)
			}
			for field := range result {
				switch field {
				case "id", "username", "first_name", "last_name", "avatar_url":
					continue
				case "status":
					if mode == "quick" {
						continue
					}
				}
				t.Errorf("%s search included unexpected field %s", mode, field)
			}
		}
	}
	checkSearch(true)
	owner.req("PATCH", p("/users/me/privacy"), map[string]any{"searchable": false}, 200)
	checkSearch(false)

	// Opting out of discovery leaves the account holder's own settings intact.
	self := owner.req("GET", p("/users/me"), nil, 200)
	privacy, ok := self["privacy"].(map[string]any)
	if !ok || privacy["searchable"] != false || self["email"] != "contact@example.com" ||
		self["two_factor_enabled"] != false || self["username"] != owner.Username {
		t.Fatal("owner did not receive their own contact and privacy settings")
	}
}
