package httpapi

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"socialnet/internal/av"
	"socialnet/internal/worker"
)

func TestFrontendServing(t *testing.T) {
	ts := setup(t, 1000)
	for _, path := range []string{"/", "/u/anna", "/im/5", "/oauth/authorize?client_id=x"} {
		resp, err := http.Get(ts.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		csp := resp.Header.Get("Content-Security-Policy")
		if resp.StatusCode != 200 || !strings.Contains(string(body), `id="app"`) ||
			!strings.Contains(csp, "script-src 'self';") || strings.Contains(csp, "unsafe") {
			t.Fatalf("%s: %d csp=%q", path, resp.StatusCode, csp)
		}
	}
	resp, _ := http.Get(ts.URL + "/static/app/main.js")
	etag := resp.Header.Get("ETag")
	resp.Body.Close()
	if resp.StatusCode != 200 || !strings.HasPrefix(resp.Header.Get("Content-Type"), "text/javascript") || etag == "" {
		t.Fatalf("main.js: %d %s", resp.StatusCode, resp.Header.Get("Content-Type"))
	}
	req, _ := http.NewRequest("GET", ts.URL+"/static/app/main.js", nil)
	req.Header.Set("If-None-Match", etag)
	if resp, _ := http.DefaultClient.Do(req); resp.StatusCode != 304 {
		t.Fatalf("etag revalidation: %d", resp.StatusCode)
	}
	// сервис-воркер с корня: список файлов оболочки подставлен, версия есть
	resp, err := http.Get(ts.URL + "/sw.js")
	if err != nil {
		t.Fatal(err)
	}
	sw, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || !strings.Contains(string(sw), `"/static/app/bundle.js"`) || strings.Contains(string(sw), `"/static/app/main.js"`) || strings.Contains(string(sw), "__ASSETS__") ||
		strings.Contains(string(sw), "__VERSION__") || strings.Contains(string(sw), "index.html") || resp.Header.Get("Cache-Control") != "no-cache" {
		t.Fatalf("sw.js: %d %v %.300s", resp.StatusCode, resp.Header, sw)
	}
	if resp, _ := http.Get(ts.URL + "/manifest.webmanifest"); resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "application/manifest+json" {
		t.Fatalf("manifest: %d %v", resp.StatusCode, resp.Header)
	}
	// API не превращается в index.html, исходники и типы не отдаются
	for path, want := range map[string]int{"/api/v1/nope": 404, "/static/../go.mod": 404, "/static/vendor/preact/index.d.ts": 404, "/static/nope.js": 404} {
		resp, _ := http.Get(ts.URL + path)
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != want || strings.Contains(string(body), `id="app"`) {
			t.Errorf("%s: %d", path, resp.StatusCode)
		}
	}
}

// TestFrontendE2E — сценарий в Chromium (Playwright). Нужны node и playwright.
func TestFrontendE2E(t *testing.T) {
	if testing.Short() {
		t.Skip("short")
	}
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not installed")
	}
	if exec.Command(node, "-e", "require('playwright')").Run() != nil {
		t.Skip("playwright not installed")
	}
	ts, srv, _ := setupFull(t, 1000)
	srv.uploadLimiter = newIPRateLimiter(100, 100)
	// карта без интернета: источник тайлов — заглушка с сеткой
	tiles := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(fakeTile(t)) }))
	t.Cleanup(tiles.Close)
	srv.cfg.TileURL, srv.cfg.TileMaxZoom, srv.cfg.TileAttribution = tiles.URL+"/{z}/{x}/{y}.png", 17, "© тестовая карта"
	srv.tiles = newTileProxy(t.TempDir())
	// прогноз без интернета: 10 дней от сегодня, на шестой день — гроза
	meteo := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		var days, codes, tmax, tmin, pr, prob, wind, gust []string
		for i := range 10 {
			days = append(days, `"`+time.Now().AddDate(0, 0, i).Format("2006-01-02")+`"`)
			code, g := "2", "8"
			if i == 5 {
				code, g = "95", "22"
			}
			codes, gust = append(codes, code), append(gust, g)
			tmax, tmin, pr, prob, wind = append(tmax, "6.5"), append(tmin, "-2"), append(pr, "1.2"), append(prob, "40"), append(wind, "5")
		}
		j := func(v []string) string { return "[" + strings.Join(v, ",") + "]" }
		_, _ = w.Write([]byte(`{"elevation":1150,"daily":{"time":` + j(days) + `,"weather_code":` + j(codes) +
			`,"temperature_2m_max":` + j(tmax) + `,"temperature_2m_min":` + j(tmin) + `,"precipitation_sum":` + j(pr) +
			`,"precipitation_probability_max":` + j(prob) + `,"wind_speed_10m_max":` + j(wind) + `,"wind_gusts_10m_max":` + j(gust) + `}}`))
	}))
	t.Cleanup(meteo.Close)
	srv.cfg.WeatherURL = meteo.URL
	srv.weather = newWeatherCache()
	// видео для проверки плеера: воркер обрабатывает очередь в фоне
	var clip string
	if av.Available() {
		data := genMedia(t, "clip.mp4", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=24:duration=4",
			"-f", "lavfi", "-i", "sine=duration=4", "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac")
		clip = filepath.Join(t.TempDir(), "clip.mp4")
		if err := os.WriteFile(clip, data, 0o600); err != nil {
			t.Fatal(err)
		}
		ctx, cancel := context.WithCancel(context.Background())
		t.Cleanup(cancel)
		go (&worker.Worker{Store: srv.store, AV: srv.avStore, Log: slog.New(&failOnError{t: t})}).Run(ctx)
	}
	srv.showcase.ttl = time.Nanosecond // витрина гостей — без минутного кеша
	// Анна — администратор: роль читается из базы на каждом запросе,
	// поэтому достаточно выставить её, как только Анна зарегистрируется.
	adminCtx, stopAdmin := context.WithCancel(context.Background())
	t.Cleanup(stopAdmin)
	go func() {
		for adminCtx.Err() == nil {
			tag, err := srv.store.Pool().Exec(adminCtx, `UPDATE users SET role = 'admin' WHERE username = 'anna' AND role = 'user'`)
			if err == nil && tag.RowsAffected() > 0 {
				var id int64
				if err := srv.store.Pool().QueryRow(adminCtx, `SELECT id FROM users WHERE username='anna'`).Scan(&id); err != nil {
					t.Error(err)
					return
				}
				if err := srv.store.BootstrapStaff(adminCtx, id, "admin"); err != nil {
					t.Error(err)
				}
				return
			}
			time.Sleep(50 * time.Millisecond)
		}
	}()
	_, file, _, _ := runtime.Caller(0)
	script := filepath.Join(filepath.Dir(file), "../../web/e2e/smoke.mjs")
	shots := os.Getenv("E2E_SCREENSHOTS")
	if shots == "" {
		shots = t.TempDir()
	}
	cmd := exec.Command(node, script, ts.URL, shots, clip)
	// LANG: без UTF-8-локали Chromium в Linux заменяет кириллическое имя скачиваемого файла на «download»
	cmd.Env = append(os.Environ(), "NODE_PATH="+os.Getenv("NODE_PATH"), "LANG=C.UTF-8")
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("e2e: %v\n%s", err, out)
	}
	t.Logf("%s", out)
}

// fakeTile — светлый тайл с сеткой, чтобы на снимках была видна карта.
func fakeTile(t *testing.T) []byte {
	img := image.NewRGBA(image.Rect(0, 0, 256, 256))
	for y := range 256 {
		for x := range 256 {
			c := color.RGBA{0xEE, 0xF1, 0xE8, 0xFF}
			if x%64 == 0 || y%64 == 0 {
				c = color.RGBA{0xC9, 0xD3, 0xC0, 0xFF}
			}
			img.Set(x, y, c)
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}
