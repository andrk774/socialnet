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

func TestYandexTiles(t *testing.T) {
	if yandexTiles("") != "" {
		t.Fatal("provider without key")
	}
	u, err := url.Parse(yandexTiles("test&key=#value"))
	if err != nil {
		t.Fatal(err)
	}
	if u.Host != "tiles.api-maps.yandex.ru" || u.Scheme != "https" || u.Query().Get("apikey") != "test&key=#value" || u.Query().Get("projection") != "web_mercator" || u.Query().Get("x") != "{x}" || u.Fragment != "" {
		t.Fatal("invalid template")
	}
	s := &Server{}
	if !strings.Contains(s.pageCSP(), "https://tiles.api-maps.yandex.ru") {
		t.Fatal("provider blocked")
	}
}
