package httpapi

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"socialnet/internal/config"
	"socialnet/internal/safehttp"
	"time"
)

// Only administrator-configured literal addresses for the exact issuer authority
// may bypass the public-address policy. Dial directly to a validated IP, retain
// normal TLS hostname verification, and never apply the exception to other hosts.
func identityClient(cfg config.IdentityProvider) (*http.Client, error) {
	client := safehttp.Client(10 * time.Second)
	transport := client.Transport.(*http.Transport)
	issuer, err := url.Parse(cfg.Issuer)
	if err != nil {
		return nil, err
	}
	ips := make([]netip.Addr, 0, len(cfg.TrustedIPs))
	for _, raw := range cfg.TrustedIPs {
		ip, e := netip.ParseAddr(raw)
		if e != nil || !identityTrustedIP(ip) {
			return nil, fmt.Errorf("invalid trusted identity IP")
		}
		ips = append(ips, ip.Unmap())
	}
	if cfg.CAFile != "" {
		pem, e := os.ReadFile(cfg.CAFile)
		if e != nil {
			return nil, e
		}
		roots, e := x509.SystemCertPool()
		if e != nil {
			roots = x509.NewCertPool()
		}
		if !roots.AppendCertsFromPEM(pem) {
			return nil, fmt.Errorf("invalid identity CA")
		}
		transport.TLSClientConfig = &tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots}
	}
	if len(ips) > 0 {
		publicDial := transport.DialContext
		port := issuer.Port()
		if port == "" {
			port = "443"
		}
		authority := net.JoinHostPort(issuer.Hostname(), port)
		transport.DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
			if address != authority {
				return publicDial(ctx, network, address)
			}
			var last error
			for _, ip := range ips {
				conn, e := (&net.Dialer{Timeout: 5 * time.Second}).DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
				if e == nil {
					return conn, nil
				}
				last = e
			}
			return nil, last
		}
	}
	client.Transport = identityHTTPS{transport}
	return client, nil
}
func identityTrustedIP(ip netip.Addr) bool {
	ip = ip.Unmap()
	// Only RFC1918/ULA private addresses or already-public addresses; no loopback,
	// link-local metadata, unspecified, multicast, CGNAT or reserved ranges.
	return ip.IsValid() && (ip.IsPrivate() || safehttp.Allowed(ip)) && !ip.IsLoopback()
}
