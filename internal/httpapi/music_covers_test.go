package httpapi

import (
	"bytes"
	"image"
	"image/jpeg"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCoverRepairPreservesAudioAndRejectsDowngrades(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	s.uploadLimiter = newIPRateLimiter(100, 100)
	owner, other := register(t, ts, "coverowner"), register(t, ts, "coverother")
	id := "cc111111-1111-4111-8111-111111111111"
	_, err := s.store.Pool().Exec(t.Context(), `INSERT INTO tracks (id,uploader_id,title,artist,duration_sec,size_bytes,source_sha256,has_cover) VALUES ($1,$2,'Exact track','Artist',10,4,$3,true)`, id, owner.ID, strings.Repeat("a", 64))
	if err != nil {
		t.Fatal(err)
	}
	dir, err := s.avStore.Dir("tracks", id)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.MkdirAll(dir, 0750); err != nil {
		t.Fatal(err)
	}
	makeImage := func(side int) []byte {
		var b bytes.Buffer
		if err := jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, side, side)), nil); err != nil {
			t.Fatal(err)
		}
		return b.Bytes()
	}
	// Legacy covers have no dimension columns. Read their actual header before replacement.
	if err = os.WriteFile(filepath.Join(dir, "poster.jpg"), makeImage(68), 0600); err != nil {
		t.Fatal(err)
	}
	audio := []byte("unchanged audio")
	if err = os.WriteFile(filepath.Join(dir, "audio.mp3"), audio, 0600); err != nil {
		t.Fatal(err)
	}
	path := "/api/v1/tracks/" + id + "/cover"
	upgrade := map[string]string{"upgrade_only": "true"}
	for _, side := range []int{32, 68} {
		if code, _ := uploadFile(t, ts, owner, path, "cover.jpg", makeImage(side), upgrade); code != 409 {
			t.Fatalf("legacy downgrade %d: %d", side, code)
		}
	}
	if code, _ := uploadFile(t, ts, other, path, "cover.jpg", makeImage(1200), upgrade); code != 403 {
		t.Fatalf("ownership: %d", code)
	}
	code, updated := uploadFile(t, ts, owner, path, "cover.jpg", makeImage(1800), upgrade)
	if code != 200 {
		t.Fatalf("upgrade: %d %v", code, updated)
	}
	for field, side := range map[string]int{"cover_original_url": 1800, "cover_large_url": 1600, "cover_thumb_url": 320} {
		u, ok := updated[field].(string)
		if !ok {
			t.Fatalf("missing %s", field)
		}
		resp, err := http.Get(ts.URL + u)
		if err != nil {
			t.Fatal(err)
		}
		cfg, _, err := image.DecodeConfig(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != 200 || err != nil || cfg.Width != side {
			t.Fatalf("%s: %d %+v %v", field, resp.StatusCode, cfg, err)
		}
	}
	for _, side := range []int{320, 1800} {
		if code, _ := uploadFile(t, ts, owner, path, "cover.jpg", makeImage(side), upgrade); code != 409 {
			t.Fatalf("downgrade: %d", code)
		}
	}
	// Concurrent replacement after a check must not overwrite the new pointer.
	if err = s.store.SetTrackCover(t.Context(), id, owner.ID, strings.Repeat("b", 64), 2000, 2000, true, ""); err == nil {
		t.Fatal("stale upgrade replaced cover")
	}
	got, _ := os.ReadFile(filepath.Join(dir, "audio.mp3"))
	if !bytes.Equal(got, audio) {
		t.Fatal("audio changed")
	}
	var count int
	if err = s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM tracks`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("duplicate tracks: %d %v", count, err)
	}
	for _, suffix := range []string{"?v=stale&size=large", "?size=invalid"} {
		resp, err := http.Get(ts.URL + "/audio-covers/" + id + ".jpg" + suffix)
		if err != nil {
			t.Fatal(err)
		}
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		if resp.StatusCode != 404 {
			t.Fatalf("bad variant: %d", resp.StatusCode)
		}
	}
}
