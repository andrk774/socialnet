package httpapi

import (
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"socialnet/internal/av"
)

// SOCIALNET_TEST_AUDIO optionally supplies a local fixture. It is never committed.
// setupFull requires a disposable database: it rebuilds the public schema.
func TestMusicAACImport(t *testing.T) {
	needFFmpeg(t)
	ts, srv, _ := setupFull(t, 1000)
	srv.uploadLimiter = newIPRateLimiter(100, 100)
	user := register(t, ts, "aacimport")
	var source []byte
	if path := os.Getenv("SOCIALNET_TEST_AUDIO"); path != "" {
		var err error
		source, err = os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
	} else {
		source = genMedia(t, "sample.aac", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:a", "aac", "-f", "adts")
	}
	sourcePath := filepath.Join(t.TempDir(), "source.aac")
	if err := os.WriteFile(sourcePath, source, 0600); err != nil {
		t.Fatal(err)
	}
	original, err := av.ProbeFile(t.Context(), sourcePath)
	if err != nil {
		t.Fatal(err)
	}
	for _, filename := range []string{"downloaded.mp3", "downloaded.aac"} {
		t.Run(filename, func(t *testing.T) {
			code, track := uploadFile(t, ts, user, "/api/v1/tracks", filename, source, map[string]string{"title": "AAC import test", "artist": "Test fixture"})
			if code != 201 {
				t.Fatalf("upload: %d %v", code, track)
			}
			if track["title"] != "AAC import test" || track["in_my_music"] != true {
				t.Fatalf("metadata: %v", track)
			}
			url := ts.URL + track["url"].(string)
			resp, err := http.Get(url)
			if err != nil {
				t.Fatal(err)
			}
			data, err := io.ReadAll(resp.Body)
			resp.Body.Close()
			if err != nil || resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "audio/mpeg" || len(data) == 0 {
				t.Fatalf("playback download: %d %v", resp.StatusCode, err)
			}
			path := filepath.Join(t.TempDir(), "result.mp3")
			if err := os.WriteFile(path, data, 0600); err != nil {
				t.Fatal(err)
			}
			probe, err := av.ProbeFile(t.Context(), path)
			if err != nil || probe.Audio() == nil || probe.Audio().CodecName != "mp3" || probe.Seconds < 1 {
				t.Fatalf("output probe: %+v %v", probe, err)
			}
			if math.Abs(probe.Seconds-original.Seconds) > 1 {
				t.Fatalf("duration changed: %.3f -> %.3f", original.Seconds, probe.Seconds)
			}
			if log, err := exec.CommandContext(t.Context(), "ffmpeg", "-v", "error", "-xerror", "-i", path, "-f", "null", "-").CombinedOutput(); err != nil {
				t.Fatalf("decode: %v %s", err, log)
			}
			req, _ := http.NewRequest("GET", url, nil)
			req.Header.Set("Range", "bytes=100-199")
			partial, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			chunk, err := io.ReadAll(partial.Body)
			partial.Body.Close()
			if err != nil || partial.StatusCode != 206 || len(chunk) != 100 {
				t.Fatalf("seek: %d %v", partial.StatusCode, err)
			}
			t.Logf("import=201 playback=200 seek=206 output=%s duration=%.3f bytes=%d", probe.Audio().CodecName, probe.Seconds, len(data))
		})
	}
}
