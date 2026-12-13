//go:build music_import_audit

package httpapi

import (
	"testing"

	"socialnet/internal/av"
)

// This deliberately reproduces a missing import guarantee. It is opt-in because
// its success means the audited defect still exists, not that a release is safe.
func TestVKImportAuditDuplicateUpload(t *testing.T) {
	if !av.Available() {
		t.Fatal("audit requires ffmpeg and ffprobe")
	}
	ts, srv, _ := setupFull(t, 1000)
	srv.uploadLimiter = newIPRateLimiter(100, 100)
	u := register(t, ts, "auditmusic")
	verifyEmail(t, srv, u)
	song := genMedia(t, "audit.mp3", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "libmp3lame")
	fields := map[string]string{"title": "Audit fixture", "artist": "Synthetic tone"}
	code, first := uploadFile(t, ts, u, "/api/v1/tracks", "audit.mp3", song, fields)
	if code != 201 {
		t.Fatalf("first upload: %d %v", code, first)
	}
	code, second := uploadFile(t, ts, u, "/api/v1/tracks", "audit.mp3", song, fields)
	if code != 201 || first["id"] == second["id"] {
		t.Fatalf("expected current duplicate-upload defect: %d %v %v", code, first, second)
	}
	var tracks, hashes int
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*), count(DISTINCT source_sha256) FROM tracks WHERE uploader_id=$1`, u.ID).Scan(&tracks, &hashes); err != nil {
		t.Fatal(err)
	}
	if tracks != 2 || hashes != 1 {
		t.Fatalf("expected 2 tracks with identical source hash, got %d / %d", tracks, hashes)
	}
	t.Log("REPRODUCED: two identical multipart uploads created two UUIDs and two library entries; source_sha256 does not deduplicate uploads")
}
