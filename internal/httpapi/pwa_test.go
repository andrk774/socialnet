package httpapi

import (
	"strings"
	"testing"
)

func TestServiceWorkerShellExcludesOptionalDownloads(t *testing.T) {
	files := map[string]staticFile{
		"/static/sw.js":                    {data: []byte(`const VERSION="__VERSION__";const ASSETS=__ASSETS__;`)},
		"/static/index.html":               {etag: "shell"},
		"/static/app/main.js":              {etag: "main"},
		"/static/downloads/app.apk":        {etag: "apk"},
		"/static/call-effects/model.wasm":  {etag: "model"},
		"/static/ui-pilot/index.html":      {etag: "pilot"},
		"/static/mail-examples/letter.css": {etag: "mail-gallery"},
		"/static/games/tetris/engine.mjs":  {etag: "optional-game"},
	}
	before := string(buildServiceWorker(files))
	if !strings.Contains(before, `"/static/app/main.js"`) {
		t.Fatal("missing application shell")
	}
	for _, forbidden := range []string{".apk", ".wasm", "/static/games/", "/static/mail-examples/", "index.html", "__ASSETS__", "__VERSION__"} {
		if strings.Contains(before, forbidden) {
			t.Fatalf("unexpected shell asset %s", forbidden)
		}
	}
	files["/static/sw.js"] = staticFile{data: []byte(`const VERSION="__VERSION__";const ASSETS=__ASSETS__;/*changed policy*/`)}
	after := string(buildServiceWorker(files))
	if strings.Split(before, ";")[0] == strings.Split(after, ";")[0] {
		t.Fatal("worker policy changes must invalidate the old cache")
	}
}

func TestServiceWorkerBundledShell(t *testing.T) {
	files := map[string]staticFile{
		"/static/sw.js":         {data: []byte(`const VERSION="__VERSION__";const ASSETS=__ASSETS__;`)},
		"/static/index.html":    {etag: "shell"},
		"/static/app/main.js":   {etag: "main"},
		"/static/app/router.js": {etag: "router"},
		"/static/app/bundle.js": {etag: "bundle"},
		"/static/styles.css":    {etag: "styles"},
	}
	output := string(buildServiceWorker(files))
	if !strings.Contains(output, `"/static/app/bundle.js"`) || !strings.Contains(output, `"/static/styles.css"`) {
		t.Fatal("missing bundled shell assets")
	}
	if strings.Contains(output, `"/static/app/main.js"`) || strings.Contains(output, `"/static/app/router.js"`) {
		t.Fatal("duplicate application modules in shell")
	}
}

func TestServiceWorkerBundlesApplicationCSS(t *testing.T) {
	files := loadStatic()
	output := string(buildServiceWorker(files))
	if !strings.Contains(output, `"/static/entry.css"`) || !strings.Contains(output, `"/static/vendor/leaflet/leaflet.css"`) {
		t.Fatal("missing application or map styling")
	}
	if strings.Contains(output, `"/static/styles.css"`) || strings.Contains(output, `"/static/mango-ui.css"`) {
		t.Fatal("duplicate compiled styles")
	}
}
