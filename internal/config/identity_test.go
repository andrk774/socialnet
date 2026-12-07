package config

import "testing"

func TestIdentityModes(t *testing.T) {
	p := IdentityProvider{Enabled: true, Issuer: "https://id.example.org/realms/mango", ClientID: "socialnet", ClientSecret: "test"}
	cases := []struct {
		name  string
		c     IdentityConfig
		valid bool
	}{
		{"default", IdentityConfig{}, true},
		{"standalone", IdentityConfig{Mode: "standalone"}, true},
		{"custom independently", IdentityConfig{Mode: "standalone", Custom: p}, true},
		{"hybrid", IdentityConfig{Mode: "hybrid", Mango: p, Custom: p}, true},
		{"ecosystem", IdentityConfig{Mode: "ecosystem", Mango: p}, true},
		{"mango standalone contradiction", IdentityConfig{Mode: "standalone", Mango: p}, false},
		{"ecosystem without idp", IdentityConfig{Mode: "ecosystem"}, false},
		{"ecosystem custom bypass", IdentityConfig{Mode: "ecosystem", Mango: p, Custom: p}, false},
		{"unknown mode", IdentityConfig{Mode: "typo"}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.c.Validate() == nil; got != tc.valid {
				t.Fatalf("valid=%v", got)
			}
		})
	}
	for _, issuer := range []string{"http://id.example.org", "https://u:p@id.example.org", "https://id.example.org/#x", "https://id.example.org/?x=1", "https://id.example.org/"} {
		q := p
		q.Issuer = issuer
		if (IdentityConfig{Mode: "hybrid", Mango: q}).Validate() == nil {
			t.Errorf("accepted %s", issuer)
		}
	}
}
