package httpapi

import (
	"net/http"
	"net/netip"
	"socialnet/internal/config"
	"testing"
)

func TestIdentityTrustedAddresses(t *testing.T) {
	for _, ip := range []string{"127.0.0.1", "::1", "169.254.169.254", "0.0.0.0", "100.100.100.200", "224.0.0.1", "::ffff:127.0.0.1", "198.18.0.1"} {
		if identityTrustedIP(netip.MustParseAddr(ip)) {
			t.Errorf("unsafe address accepted: %s", ip)
		}
	}
	for _, ip := range []string{"172.29.231.2", "10.0.1.2", "fd00::2"} {
		if !identityTrustedIP(netip.MustParseAddr(ip)) {
			t.Errorf("explicit private address rejected: %s", ip)
		}
	}
	for _, ip := range []string{"metadata.internal", "169.254.169.254", "10.0.0.0/8"} {
		if _, e := identityClient(config.IdentityProvider{Issuer: "https://id.example/realm", TrustedIPs: []string{ip}}); e == nil {
			t.Errorf("bad trust config accepted: %s", ip)
		}
	}
	c, e := identityClient(config.IdentityProvider{Issuer: "https://id.example/realm", TrustedIPs: []string{"172.29.231.2"}})
	if e != nil {
		t.Fatal(e)
	}
	tr := c.Transport.(identityHTTPS).RoundTripper.(*http.Transport)
	if tr.TLSClientConfig != nil && tr.TLSClientConfig.InsecureSkipVerify {
		t.Fatal("TLS verification disabled")
	}
	if tr.Proxy != nil {
		t.Fatal("proxy must be disabled")
	}
}
