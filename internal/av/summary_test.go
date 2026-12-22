package av

import (
	"encoding/binary"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestSummaryMediaBounds(t *testing.T) {
	s, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range []int{-1, 0, 1801} {
		if got := s.SummaryMedia(t.Context(), "invalid", n, true); got != (SummaryMedia{}) {
			t.Fatal(got)
		}
	}
	if _, err = s.summaryInput(t.Context(), t.TempDir(), "bad", "360p.mp4", 128); err == nil {
		t.Fatal("accepted invalid id")
	}
}

func TestSummaryOCRQuality(t *testing.T) {
	tsv := "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n" +
		"5\t1\t1\t1\t1\t1\t0\t0\t40\t20\t98.6\tЙ\n" +
		"5\t1\t2\t1\t1\t1\t0\t0\t40\t20\t34.8\tучастие\n" +
		"5\t1\t3\t1\t1\t1\t0\t0\t40\t20\t19\tне\n" +
		"5\t1\t3\t1\t1\t2\t0\t0\t40\t20\t98\tнужно\n" +
		"5\t1\t4\t1\t1\t1\t0\t0\t40\t20\t90.1\tЗапуск\n" +
		"5\t1\t4\t1\t1\t2\t0\t0\t40\t20\t88\tпроекта\n"
	if got := screenLines(tsv); got != "Запуск проекта" {
		t.Fatal(got)
	}
}

func TestSummaryAudioSampling(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg unavailable")
	}
	for _, n := range []int{5, 100} {
		src := gen(t, "sample.mp4", "-f", "lavfi", "-i", "sine=frequency=440:duration=100", "-c:a", "aac")
		out := filepath.Join(t.TempDir(), "sample.wav")
		if err := summaryAudio(t.Context(), src, out, n); err != nil {
			t.Fatal(err)
		}
		fi, err := os.Stat(out)
		if err != nil || fi.Size() < 32000 || fi.Size() > 61*32000 {
			t.Fatal(fi, err)
		}
	}
}

func TestSummaryMediaLocalFixture(t *testing.T) {
	// Optional multilingual integration fixture with no external API. The test
	// file contains a Russian slide and the public JFK sample from whisper.cpp.
	src := os.Getenv("SOCIAL_TEST_SUMMARY_MP4")
	if src == "" {
		t.Skip("set SOCIAL_TEST_SUMMARY_MP4 to the mixed-language fixture")
	}
	s, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	const id = "11111111-1111-4111-8111-111111111111"
	dst, _ := s.Path("videos", id, "360p.mp4")
	if err = os.MkdirAll(filepath.Dir(dst), 0700); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(src)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(dst, data, 0600); err != nil {
		t.Fatal(err)
	}
	m := s.SummaryMedia(t.Context(), id, 11, true)
	if !strings.Contains(m.Screen, "Запуск проекта 21 мая") || !strings.Contains(m.Speech, "fellow Americans") {
		t.Fatalf("%+v", m)
	}
	if got := s.SummaryMedia(t.Context(), id, 11, false); got.Speech != "" || got.Screen == "" {
		t.Fatal(got)
	}
}

func TestSummaryQuietAudio(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg unavailable")
	}
	src := gen(t, "speech.mp4", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-af", "volume=0.01", "-c:a", "aac")
	out := filepath.Join(t.TempDir(), "speech.wav")
	if err := summaryAudio(t.Context(), src, out, 3); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(out)
	if err != nil || len(b) < 64000 {
		t.Fatal("missing WAV data", err)
	}
	var peak int16
	for i := 32000; i < 63999; i += 2 {
		v := int16(binary.LittleEndian.Uint16(b[i:]))
		if v > peak {
			peak = v
		}
	}
	if peak < 150 || peak > 1500 {
		t.Fatalf("unexpected gain, peak %d", peak)
	}
}
