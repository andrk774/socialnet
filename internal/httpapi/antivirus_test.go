package httpapi

import (
	"bytes"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"testing"

	"socialnet/internal/av"
)

func TestUnavailableAntivirusRemovesUpload(t *testing.T) {
	t.Setenv("MANGO_ANTIVIRUS_MODE", "required")
	t.Setenv("MANGO_ANTIVIRUS_ADDR", "127.0.0.1:1")
	store, err := av.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s := &Server{avStore: store}
	var body bytes.Buffer
	m := multipart.NewWriter(&body)
	p, err := m.CreateFormFile("file", "hello.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Write([]byte("A harmless test document")); err != nil {
		t.Fatal(err)
	}
	if err = m.Close(); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest("POST", "/upload", &body)
	r.Header.Set("Content-Type", m.FormDataContentType())
	w := httptest.NewRecorder()
	up, ok := s.receiveUpload(w, r, 1024)
	if ok || up != nil || w.Code != 503 || w.Header().Get("Retry-After") == "" {
		t.Fatalf("unexpected upload result: ok=%v status=%d", ok, w.Code)
	}
	dir, err := store.TempDir()
	if err != nil {
		t.Fatal(err)
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 0 {
		t.Fatalf("quarantine not cleaned: %v, %v", entries, err)
	}
}
