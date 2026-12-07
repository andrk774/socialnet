package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"

	"socialnet/internal/store"
)

func TestRestoreMusicImport(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "restorealice"), register(t, ts, "restorebob")
	sha := sha256.Sum256([]byte("original source file"))
	other := sha256.Sum256([]byte("different source file"))
	const track = "11111111-1111-4111-8111-111111111111"
	const duplicate = "22222222-2222-4222-8222-222222222222"
	add := func(id string, owner int64) {
		t.Helper()
		if err := s.store.CreateTrack(t.Context(), store.NewTrack{ID: id, UploaderID: owner, Title: "Song", Artist: "Artist", DurationSec: 60, Size: 100, SourceSHA: sha[:]}); err != nil {
			t.Fatal(err)
		}
	}
	add(track, a.ID)
	request := func(u *tuser, key string, checksum []byte, status int) map[string]any {
		t.Helper()
		return u.req("POST", p("/music/imports/restore"), map[string]string{"key": key, "source_sha256": hex.EncodeToString(checksum), "title": "Song", "artist": "Artist"}, status)
	}
	if v := request(b, "vk:9_1", sha[:], 200); v["state"] != "missing" || v["track"] != nil {
		t.Fatal("Foreign hash disclosed", v)
	}
	if v := request(a, "vk:9_1", other[:], 200); v["state"] != "missing" {
		t.Fatal("Metadata guessed a match", v)
	}
	for range 2 {
		v := request(a, "vk:9_1", sha[:], 200)
		if v["state"] != "imported" || v["track"].(map[string]any)["id"] != track {
			t.Fatal(v)
		}
	}
	if id, err := s.store.ImportedTrack(t.Context(), a.ID, "vk:9_1", importFingerprint(sha[:], "Song", "Artist")); err != nil || id != track {
		t.Fatal("Receipt missing", id, err)
	}
	request(a, "vk:9_1", other[:], 409)
	request(a, "invalid", sha[:], 422)
	request(a, "vk:9_1", []byte{1}, 422)
	add(duplicate, a.ID)
	if v := request(a, "vk:9_2", sha[:], 200); v["state"] != "ambiguous" || v["track"] != nil {
		t.Fatal("Picked an arbitrary duplicate", v)
	}
	if _, err := s.store.Pool().Exec(t.Context(), `UPDATE tracks SET removed_at=now() WHERE id=$1`, track); err != nil {
		t.Fatal(err)
	}
	request(a, "vk:9_1", sha[:], 409)
	var count int
	if err := s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM tracks`).Scan(&count); err != nil || count != 2 {
		t.Fatal("Restore created music", count, err)
	}
}
