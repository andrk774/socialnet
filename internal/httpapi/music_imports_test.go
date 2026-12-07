package httpapi

import (
	"fmt"
	"sync"
	"testing"

	"socialnet/internal/av"
)

func TestMusicImportRecovery(t *testing.T) {
	if !av.Available() {
		t.Fatal("requires ffmpeg/ffprobe")
	}
	ts, srv, _ := setupFull(t, 1000)
	srv.uploadLimiter = newIPRateLimiter(100, 100)
	alice, bob := register(t, ts, "importalice"), register(t, ts, "importbob")
	verifyEmail(t, srv, alice)
	verifyEmail(t, srv, bob)
	song := genMedia(t, "import.mp3", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "libmp3lame")
	fields := map[string]string{"title": "Fixture", "artist": "Synthetic", "import_key": "vk:2_1"}
	upload := func(u *tuser, f map[string]string) (int, map[string]any) {
		return uploadFile(t, ts, u, "/api/v1/tracks", "fixture.mp3", song, f)
	}
	code, first := upload(alice, fields)
	if code != 201 {
		t.Fatalf("first %d %v", code, first)
	}
	code, second := upload(alice, fields)
	if code != 200 || first["id"] != second["id"] {
		t.Fatalf("retry %d %v", code, second)
	}
	tid := first["id"].(string)
	got := alice.req("GET", p("/music/imports/tracks/vk:2_1"), nil, 200)
	if got["id"] != tid {
		t.Fatal(got)
	}
	bob.req("GET", p("/music/imports/tracks/vk:2_1"), nil, 404)
	changed := map[string]string{"title": "Changed", "artist": "Synthetic", "import_key": "vk:2_1"}
	if code, _ = upload(alice, changed); code != 409 {
		t.Fatalf("payload conflict %d", code)
	}
	code, other := upload(bob, fields)
	if code != 201 || other["id"] == tid {
		t.Fatalf("owner scope %d %v", code, other)
	}
	concurrent := map[string]string{"title": "Concurrent", "import_key": "vk:2_2"}
	var wg sync.WaitGroup
	// Two concurrent transcodes fit the production AV limit. Overload (503) is
	// covered by the bounded client retry tests, not a duplicate-track failure.
	ids := make(chan string, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			code, row := upload(alice, concurrent)
			if code != 200 && code != 201 {
				t.Errorf("concurrent %d %v", code, row)
				return
			}
			ids <- row["id"].(string)
		}()
	}
	wg.Wait()
	close(ids)
	var secondID string
	for id := range ids {
		if secondID != "" && secondID != id {
			t.Fatal("duplicate concurrent track")
		}
		secondID = id
	}
	if secondID == "" {
		t.Fatal("no concurrent result")
	}
	var count int
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM tracks WHERE uploader_id=$1`, alice.ID).Scan(&count); err != nil || count != 2 {
		t.Fatalf("track count %d %v", count, err)
	}
	if code, _, data := download(t, ts, alice, "/audio/"+secondID+".mp3"); code != 200 || len(data) == 0 {
		t.Fatalf("winning audio lost: %d", code)
	}
	key := "vk-playlist:" + fmt.Sprintf("%064d", 1)
	syncList := func(u *tuser, ids []string, legacy int64, status int) map[string]any {
		return u.req("POST", p("/music/imports/playlists"), map[string]any{"import_key": key, "title": "List", "track_ids": ids, "playlist_id": legacy}, status)
	}
	pl := syncList(alice, []string{secondID}, 0, 200)
	pid := int64(pl["id"].(float64))
	if syncList(alice, []string{tid, secondID}, 0, 200)["id"] != pl["id"] {
		t.Fatal("duplicate playlist")
	}
	assertOrder := func(want []string) {
		t.Helper()
		v := alice.req("GET", p("/playlists/%d", pid), nil, 200)["tracks"].([]any)
		if len(v) != len(want) {
			t.Fatalf("playlist size %v", v)
		}
		for i, x := range v {
			if x.(map[string]any)["id"] != want[i] {
				t.Fatalf("order %v", v)
			}
		}
	}
	assertOrder([]string{tid, secondID})
	// Existing manual songs survive a partial source snapshot.
	alice.req("POST", p("/playlists/%d/tracks", pid), map[string]any{"track_id": other["id"]}, 204)
	syncList(alice, []string{tid, secondID}, 0, 200)
	assertOrder([]string{tid, secondID, other["id"].(string)})
	syncList(alice, []string{secondID}, 0, 200)
	assertOrder([]string{secondID, tid, other["id"].(string)})
	syncList(bob, []string{other["id"].(string)}, pid, 404)
	syncList(alice, []string{other["id"].(string)}, 0, 404)
	syncList(alice, []string{tid, tid}, 0, 422)
	assertOrder([]string{secondID, tid, other["id"].(string)})
	// Removal cascades the receipt; a deliberate new import may create a new track.
	alice.req("DELETE", p("/tracks/%s", tid), nil, 204)
	alice.req("GET", p("/music/imports/tracks/vk:2_1"), nil, 404)
	code, again := upload(alice, fields)
	if code != 201 || again["id"] == tid {
		t.Fatal("deleted import could not be recreated")
	}
	// Explicit rejection has no receipt and contains the retry delay.
	srv.uploadLimiter = newIPRateLimiter(.001, 1)
	_, _ = upload(alice, fields)
	if code, _ = upload(alice, map[string]string{"import_key": "vk:2_3"}); code != 429 {
		t.Fatalf("expected 429 got %d", code)
	}
	alice.req("GET", p("/music/imports/tracks/vk:2_3"), nil, 404)
}
