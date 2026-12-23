package av

import (
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"testing"
)

// Deterministic cross-platform contract shared with RecognitionFingerprintTest.
func TestRecognitionFingerprint(t *testing.T) {
	state := uint32(123456789)
	pcm := make([]byte, 8000*8*2)
	for i := 0; i < len(pcm); i += 2 {
		state = 1664525*state + 1013904223
		binary.LittleEndian.PutUint16(pcm[i:], uint16(state>>16))
	}
	data, err := audioSignature(t.Context(), pcm)
	if err != nil {
		t.Fatal(err)
	}
	const golden = "ab55e856a5d08c2f84430a244566267cb64e43d787ec0674185a74e9a2f4f49b"
	if got := fmt.Sprintf("%x", sha256.Sum256(data)); got != golden || len(data) != 980 {
		t.Errorf("fingerprint %d bytes sha256=%s", len(data), got)
	}
}

func TestRecognitionTranscodedTrack(t *testing.T) {
	need(t)
	track := gen(t, "track.mp3", "-f", "lavfi", "-i", "anoisesrc=seed=1638:d=8:r=44100", "-b:a", "192k")
	data, err := RecognitionSignature(t.Context(), track)
	if err != nil || len(data) != 980 {
		t.Fatalf("fingerprint %d bytes err=%v", len(data), err)
	}
}
