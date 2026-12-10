package httpapi

import (
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"

	"socialnet/internal/worker"
)

func TestVideoQualityBrowser(t *testing.T) {
	if os.Getenv("QUALITY_BROWSER") != "1" {
		t.Skip("set QUALITY_BROWSER=1 with Playwright and ffmpeg installed")
	}
	needFFmpeg(t)
	ts, srv, _ := setupFull(t, 1000)
	user := register(t, ts, "quality")
	clip := genMedia(t, "quality.mp4", "-f", "lavfi", "-i", "color=c=blue:s=1280x720:r=24:d=12", "-f", "lavfi", "-i", "sine=duration=12", "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac")
	code, video := uploadFile(t, ts, user, "/api/v1/videos", "Quality.mp4", clip, nil)
	if code != 202 {
		t.Fatalf("upload: %d", code)
	}
	w := worker.Worker{Store: srv.store, AV: srv.avStore, Log: slog.Default()}
	if worked, err := w.ProcessOne(t.Context()); err != nil || !worked {
		t.Fatalf("video processing: %v %v", worked, err)
	}
	_, file, _, _ := runtime.Caller(0)
	cmd := exec.Command("node", filepath.Join(filepath.Dir(file), "../../web/e2e/video-quality.mjs"), ts.URL, video["id"].(string))
	cmd.Env = os.Environ()
	output, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, output)
	}
	t.Log(string(output))
}
