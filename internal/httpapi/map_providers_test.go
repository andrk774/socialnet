package httpapi

import (
	"net/url"
	"strings"
	"testing"
)

func TestTwoGISTiles(t *testing.T) {
	if twoGISTiles("") != "" {
		t.Fatal("missing key must disable provider")
	}
	u, err := url.Parse(twoGISTiles("test&key=#value"))
	if err != nil {
		t.Fatal(err)
	}
	if u.Host != "tile0.maps.2gis.com" || u.Query().Get("key") != "test&key=#value" || u.Fragment != "" {
		t.Fatal("invalid provider URL or unescaped key")
	}
	if !strings.Contains(u.Path, "/{z}/{x}/{y}.png") {
		t.Fatal("tile template missing")
	}
	s := &Server{}
	s.cfg.TwoGISKey = "test"
	if !strings.Contains(s.pageCSP(), "https://tile0.maps.2gis.com") {
		t.Fatal("provider blocked by CSP")
	}
}
