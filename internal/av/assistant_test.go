package av

import (
	"bytes"
	"errors"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAssistantFileBounds(t *testing.T) {
	for _, input := range [][]byte{nil, []byte("hello"), bytes.Repeat([]byte("x"), (12<<20)+1)} {
		if _, err := ExtractForAssistant(t.Context(), input); !errors.Is(err, ErrUnsupported) {
			t.Fatal(err)
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewGray(image.Rect(0, 0, 9000, 1))); err != nil {
		t.Fatal(err)
	}
	if _, err := ExtractForAssistant(t.Context(), b.Bytes()); !errors.Is(err, ErrCorrupt) {
		t.Fatal(err)
	}
	summarySlot <- struct{}{}
	defer func() { <-summarySlot }()
	if _, err := ExtractForAssistant(t.Context(), []byte("sample")); !errors.Is(err, ErrAssistantBusy) {
		t.Fatal(err)
	}
}

func TestAssistantMixedMedia(t *testing.T) {
	root := os.Getenv("SOCIAL_ASSISTANT_FIXTURES")
	if root == "" {
		t.Skip("local speech and OCR fixtures required")
	}
	temp := t.TempDir()
	t.Setenv("TMPDIR", temp)
	for _, fixture := range []struct{ name, kind, expected string }{
		{"photo.png", "image", "Запуск проекта 21 мая"},
		{"text.pdf", "pdf", "Project launched"},
		{"scan.pdf", "pdf", "Запуск проекта 21 мая"},
		{"jfk.wav", "audio", "fellow Americans"},
		{"sample.mp4", "video", "fellow Americans"},
	} {
		t.Run(fixture.name, func(t *testing.T) {
			data, e := os.ReadFile(filepath.Join(root, fixture.name))
			if e != nil {
				t.Fatal(e)
			}
			result, e := ExtractForAssistant(t.Context(), data)
			if e != nil || result.Kind != fixture.kind || !strings.Contains(result.Text, fixture.expected) {
				t.Fatalf("bad %s extraction: %v, %s", fixture.kind, e, result.Text)
			}
			if result.Kind == "video" && !strings.Contains(result.Text, "Запуск проекта 21 мая") {
				t.Fatal("missing slide text")
			}
			if entries, e := os.ReadDir(temp); e != nil || len(entries) != 0 {
				t.Fatal("temporary file not removed")
			}
		})
	}
}
