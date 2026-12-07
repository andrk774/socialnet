package httpapi

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Optional fixture consumed by web/tools/test-app-previews.cjs in real Chromium.
func TestPreviewBrowserFixture(t *testing.T) {
	dir := os.Getenv("PREVIEW_FIXTURE_DIR")
	if dir == "" {
		t.Skip("browser fixture not requested")
	}
	a := appListing{Name: "Preview <test>", HostedCode: &hostedCode{
		HTML: `<main><h1>Calculator</h1><button id="sum">Calculate</button><output id="result"></output></main>`,
		CSS:  `body{background:rgb(240,245,250);font:18px system-ui}main{padding:20px}`,
		JS:   `document.getElementById('sum').onclick=()=>document.getElementById('result').textContent=String(12+3);for(const [key,fn] of Object.entries({cookie:()=>document.cookie,storage:()=>localStorage.getItem('x'),parent:()=>parent.document.body.innerHTML,top:()=>{top.location.href='/escaped'}})){try{fn();document.body.dataset[key]='allowed'}catch{document.body.dataset[key]='blocked'}}fetch('/account-secret').then(()=>document.body.dataset.network='allowed',()=>document.body.dataset.network='blocked');`,
	}}
	shell := httptest.NewRecorder()
	servePreviewShell(shell, a.Name, "/content", time.Now().Add(time.Hour))
	content := httptest.NewRecorder()
	serveHostedApp(content, a)
	for name, w := range map[string]*httptest.ResponseRecorder{"shell": shell, "content": content} {
		data, err := json.Marshal(map[string]any{"headers": w.Header(), "body": w.Body.String()})
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(filepath.Join(dir, name+".json"), data, 0600); err != nil {
			t.Fatal(err)
		}
	}

	packageCode := packageFixture()
	packageCode.Files[0].Content = `<!doctype html><html><head><link rel="stylesheet" href="css/style.css"><link rel="stylesheet" href="https://cdn.example.test/theme.css"></head><body><main id="result">Loading</main><script src="https://cdn.example.test/library.js"></script><script type="module" src="js/app.js"></script><a id="help" href="help.html">Help</a></body></html>`
	packageCode.Files[3].Content = `import {sum} from './math.mjs'; document.querySelector('#result').textContent=sum(12,3); fetch('https://api.example.test/data').then(r=>r.json()).then(v=>document.body.dataset.api=v.message); fetch('http://blocked.example.test/data').catch(()=>document.body.dataset.http='blocked');for(const [key,fn] of Object.entries({cookie:()=>document.cookie,storage:()=>localStorage.getItem('x'),parent:()=>parent.document.body.innerHTML})){try{fn();document.body.dataset[key]='allowed'}catch{document.body.dataset[key]='blocked'}}`
	fixtures := map[string]any{}
	for _, f := range packageCode.Files {
		w := httptest.NewRecorder()
		serveHostedFile(w, httptest.NewRequest("GET", "/files/"+f.Name, nil), packageCode, f.Name)
		fixtures["/files/"+f.Name] = map[string]any{"headers": w.Header(), "body": w.Body.String()}
	}
	w := httptest.NewRecorder()
	servePreviewShell(w, "Package", "/files/index.html", time.Now().Add(time.Hour))
	fixtures["/package"] = map[string]any{"headers": w.Header(), "body": w.Body.String()}
	data, err := json.Marshal(fixtures)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(dir, "package.json"), data, 0600); err != nil {
		t.Fatal(err)
	}
}
