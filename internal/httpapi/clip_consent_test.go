package httpapi

import (
	"os"
	"path/filepath"
	"socialnet/internal/av"
	"testing"
)

func TestClipCaptionConsent(t *testing.T) {
	needFFmpeg(t)
	ts, s, _ := setupFull(t, 1000)
	owner := register(t, ts, "clipowner")
	if err := setTestRole(t, s, owner.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	id := av.NewID()
	if _, err := s.store.Pool().Exec(t.Context(), `INSERT INTO videos(id,owner_id,title,status,duration_sec,source_sha256,mp4) VALUES($1,$2,'Clip','ready',2,'\x00','360p')`, id, owner.ID); err != nil {
		t.Fatal(err)
	}
	path, err := s.avStore.Path("videos", id, "360p.mp4")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	clip := genMedia(t, "short.mp4", "-f", "lavfi", "-i", "color=blue:s=320x240:r=12:d=2", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-c:v", "libx264", "-c:a", "aac")
	if err = os.WriteFile(path, clip, 0600); err != nil {
		t.Fatal(err)
	}
	route := p("/videos/%s/edit-media", id)
	body := map[string]any{"action": "compose", "layout": "mono", "start": 0, "end": 1, "auto_captions": true}
	owner.req("POST", route, body, 409)
	owner.req("PUT", p("/admin/ai"), map[string]any{"mode": "direct", "provider": "openai", "base_url": "https://api.openai.com/v1", "api_key": "test-key", "auto_captions": true, "speech_model": "test-timestamps", "allow_users": true, "monthly_microusd": 500, "request_microusd": 100}, 204)
	for _, enabled := range []bool{true, false} {
		body["auto_captions"] = enabled
		item := owner.req("POST", route, body, 202)
		var consent bool
		var audience string
		if err = s.store.Pool().QueryRow(t.Context(), `SELECT auto_captions,audience FROM videos WHERE id=$1`, item["id"]).Scan(&consent, &audience); err != nil || consent != enabled || audience != "only_me" {
			t.Fatal(err, consent, audience)
		}
	}
}
