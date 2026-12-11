package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMapSettingsAccessAndPersistence(t *testing.T) {
	srv, admin, user, _, _ := setupWallet(t)
	user.req("GET", p("/admin/maps"), nil, 403)
	user.req("PUT", p("/admin/maps"), nil, 403)
	user.req("POST", p("/admin/maps/check"), nil, 403)
	v := mapSettings{TwoGIS: true, Key: "test-key", Default: "2gis"}
	admin.req("PUT", p("/admin/maps"), v, 200)
	got, err := srv.readMapSettings(t.Context())
	if err != nil || got != v {
		t.Fatalf("persistence: %+v %v", got, err)
	}
	public := user.req("GET", p("/client-config"), nil, 200)["map"].(map[string]any)
	if public["default_provider"] != "2gis" || public["osm_enabled"] != false {
		t.Fatal(public)
	}
	v.Key = ""
	admin.req("PUT", p("/admin/maps"), v, 422)
	v.TwoGIS = false
	v.Default = "osm"
	admin.req("PUT", p("/admin/maps"), v, 200)
	public = user.req("GET", p("/client-config"), nil, 200)["map"].(map[string]any)
	if public["enabled"] != false || public["twogis_tiles"] != "" {
		t.Fatal(public)
	}
	v = mapSettings{Yandex: true, YandexKey: "yandex-test-key", Default: "yandex"}
	admin.req("PUT", p("/admin/maps"), v, 200)
	got, err = srv.readMapSettings(t.Context())
	if err != nil || got != v {
		t.Fatal("Yandex settings not persisted")
	}
	public = user.req("GET", p("/client-config"), nil, 200)["map"].(map[string]any)
	if public["enabled"] != true || public["default_provider"] != "yandex" || public["yandex_tiles"] != yandexTiles(v.YandexKey) {
		t.Fatal("Yandex configuration missing")
	}
	v.Yandex = false
	v.Default = "osm"
	admin.req("PUT", p("/admin/maps"), v, 200)
	public = user.req("GET", p("/client-config"), nil, 200)["map"].(map[string]any)
	if public["yandex_tiles"] != "" {
		t.Fatal("disabled provider exposed")
	}
}

func TestMapConnectionProbe(t *testing.T) {
	s := &Server{}
	for _, tc := range []struct {
		body   string
		status int
		ok     bool
	}{
		{string(pngTile), 200, true}, {"<html>error</html>", 200, false}, {"denied", 403, false},
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(tc.status)
			_, _ = w.Write([]byte(tc.body))
		}))
		result := s.checkMapTile(t.Context(), server.URL+"/{z}/{x}/{y}")
		server.Close()
		if strings.HasPrefix(result, "Получено") != tc.ok {
			t.Fatal(result)
		}
	}
}

func TestMapSettingsValidation(t *testing.T) {
	s := &Server{}
	for _, tc := range []struct {
		value mapSettings
		valid bool
	}{
		{mapSettings{Default: "osm"}, true},
		{mapSettings{OSM: true, Default: "osm"}, false},
		{mapSettings{TwoGIS: true, Default: "2gis"}, false},
		{mapSettings{TwoGIS: true, Key: "key", Default: "osm"}, false},
		{mapSettings{TwoGIS: true, Key: "key", Default: "2gis"}, true},
		{mapSettings{TwoGIS: true, Key: "key\nother", Default: "2gis"}, false},
		{mapSettings{Yandex: true, Default: "yandex"}, false},
		{mapSettings{Yandex: true, YandexKey: "key", Default: "yandex"}, true},
		{mapSettings{YandexKey: "key", Default: "yandex"}, false},
		{mapSettings{Yandex: true, YandexKey: "key\nother", Default: "yandex"}, false},
	} {
		v := tc.value
		if s.validateMapSettings(&v) != tc.valid {
			t.Fatalf("unexpected validation for %+v", tc.value)
		}
	}
}
