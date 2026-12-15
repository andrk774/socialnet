package httpapi

import (
	"os"
	"path/filepath"
	"testing"

	"socialnet/internal/av"
)

// Deterministic pitch sweeps over a non-periodic backing signal, generated
// in the test so the fixture does not depend on third-party music.
func recognitionSong(t *testing.T, seed string) []byte {
	t.Helper()
	return genMedia(t, "demo.mp3", "-f", "lavfi", "-i",
		"aevalsrc=0.5*sin(2*PI*(280*t+50*sin(5*t)))+0.3*sin(2*PI*(900*t+120*cos(6*t))):d=14:s=44100",
		"-f", "lavfi", "-i", "anoisesrc=r=44100:d=14:c=pink:seed="+seed,
		"-filter_complex", "amix=inputs=2", "-b:a", "192k")
}

func recognitionSample(t *testing.T, song []byte) []byte {
	t.Helper()
	path := filepath.Join(t.TempDir(), "demo.mp3")
	if err := os.WriteFile(path, song, 0600); err != nil {
		t.Fatal(err)
	}
	// 13 ms out of alignment with the 32 ms grid, reduced gain, room echo,
	// filtered and encoded a second time.
	clip := genMedia(t, "clip.mp3", "-ss", "2.029", "-i", path, "-t", "8",
		"-af", "volume=0.4,highpass=f=300,aecho=0.8:0.8:38:0.25", "-b:a", "128k")
	if err := os.WriteFile(path, clip, 0600); err != nil {
		t.Fatal(err)
	}
	data, err := av.RecognitionSignature(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestRecognitionMatch(t *testing.T) {
	needFFmpeg(t)
	song := recognitionSong(t, "1212")
	clip := recognitionSample(t, song)
	query, ok := parseRecognitionQuery(clip)
	if !ok {
		t.Fatalf("unexpected query length or low contrast: %d", len(clip))
	}
	path := filepath.Join(t.TempDir(), "demo.mp3")
	for seed, want := range map[string]bool{"1212": true, "1213": false} {
		if err := os.WriteFile(path, recognitionSong(t, seed), 0600); err != nil {
			t.Fatal(err)
		}
		signature, err := av.RecognitionSignature(t.Context(), path)
		if err != nil {
			t.Fatal(err)
		}
		distance := recognitionDistance(signature, query)
		t.Logf("seed %s, difference %.2f%%", seed, 100*float64(distance)/recognitionBits)
		if (distance <= recognitionThreshold) != want {
			t.Errorf("incorrect identification for seed %s", seed)
		}
	}
	for _, invalid := range [][]byte{nil, make([]byte, recognitionWords*4), clip[4:], append(clip, 1)} {
		if _, ok := parseRecognitionQuery(invalid); ok {
			t.Error("invalid query accepted")
		}
	}
}

func TestMusicRecognitionAPI(t *testing.T) {
	needFFmpeg(t)
	ts, s, _ := setupFull(t, 1000)
	user := register(t, ts, "recognition_owner")
	listener := register(t, ts, "recognition_fan")
	song := recognitionSong(t, "748")
	code, track := uploadFile(t, ts, user, "/api/v1/tracks", "demo.mp3", song, map[string]string{"title": "Demo", "artist": "Original"})
	if code != 201 {
		t.Fatal(code, track)
	}
	clip := recognitionSample(t, song)
	c := newClient(t, ts.URL)
	recognize := func(token string, data []byte, want int) any {
		t.Helper()
		code, out := c.do("POST", "/api/v1/music/recognize", token, map[string]any{"fingerprint": data})
		if code != want {
			t.Fatalf("status=%d, response=%v", code, out)
		}
		return out["track"]
	}
	recognize("", clip, 401)
	recognize(listener.Token, make([]byte, 980), 422)
	if recognize(listener.Token, clip, 200) != nil {
		t.Fatal("unexpected result with empty index")
	}
	if err := s.indexNextTrack(t.Context()); err != nil {
		t.Fatal(err)
	}
	found, ok := recognize(listener.Token, clip, 200).(map[string]any)
	if !ok || found["id"] != track["id"] || found["in_my_music"] != false {
		t.Fatal("missing catalog result", found)
	}
	if err := s.store.Takedown(t.Context(), "track", track["id"].(string), true, "removed"); err != nil {
		t.Fatal(err)
	}
	if recognize(listener.Token, clip, 200) != nil {
		t.Fatal("removed track recognized")
	}
}
