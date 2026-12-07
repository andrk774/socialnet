package config

import (
	"fmt"
	"net/url"
	"strings"
)

// IdentityConfig is independent of business data and defaults to local authentication.
type IdentityConfig struct {
	Mode          string
	Mango, Custom IdentityProvider
}
type IdentityProvider struct {
	Enabled                        bool
	Issuer, ClientID, ClientSecret string
	TrustedIPs                     []string
	CAFile                         string
}

func (c IdentityConfig) LocalAllowed() bool { return c.Mode != "ecosystem" }
func (c IdentityConfig) Provider(id string) (IdentityProvider, bool) {
	switch id {
	case "mango":
		return c.Mango, c.Mango.Enabled
	case "custom":
		return c.Custom, c.Custom.Enabled && c.Mode != "ecosystem"
	}
	return IdentityProvider{}, false
}
func loadIdentity() (IdentityConfig, error) {
	c := IdentityConfig{Mode: getenv("AUTH_MODE", "standalone")}
	for _, item := range []struct {
		prefix string
		p      *IdentityProvider
	}{{"MANGO_ID", &c.Mango}, {"CUSTOM_OIDC", &c.Custom}} {
		var err error
		item.p.Enabled, err = boolean(item.prefix+"_ENABLED", false)
		if err != nil {
			return c, err
		}
		item.p.Issuer = getenv(item.prefix+"_ISSUER", "")
		item.p.ClientID = getenv(item.prefix+"_CLIENT_ID", "")
		item.p.ClientSecret = getenv(item.prefix+"_CLIENT_SECRET", "")
		item.p.TrustedIPs = strings.Fields(getenv(item.prefix+"_TRUSTED_IPS", ""))
		item.p.CAFile = getenv(item.prefix+"_CA_FILE", "")
	}
	return c, c.Validate()
}
func (c IdentityConfig) Validate() error {
	if c.Mode != "" && c.Mode != "standalone" && c.Mode != "hybrid" && c.Mode != "ecosystem" {
		return fmt.Errorf("invalid AUTH_MODE")
	}
	if (c.Mode == "standalone" || c.Mode == "") && c.Mango.Enabled {
		return fmt.Errorf("mango ID requires hybrid or ecosystem mode")
	}
	if c.Mode == "ecosystem" && (!c.Mango.Enabled || c.Custom.Enabled) {
		return fmt.Errorf("ecosystem requires Mango ID and disables Custom OIDC")
	}
	for _, p := range []IdentityProvider{c.Mango, c.Custom} {
		if !p.Enabled {
			continue
		}
		u, e := url.Parse(p.Issuer)
		if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || strings.HasSuffix(p.Issuer, "/") {
			return fmt.Errorf("OIDC issuer must be an exact HTTPS issuer without credentials, query, fragment or trailing slash")
		}
		if p.ClientID == "" || p.ClientSecret == "" {
			return fmt.Errorf("enabled OIDC provider requires client ID and secret")
		}
	}
	return nil
}
