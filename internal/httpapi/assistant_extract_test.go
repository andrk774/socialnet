package httpapi

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAssistantFilePermissions(t *testing.T) {
	_, admin, user, _, _ := setupWallet(t)
	server := &httptest.Server{URL: admin.base}
	upload := func(u *tuser, expected int) {
		status, _ := uploadFile(t, server, u, p("/ai/extract"), "empty.pdf", []byte("not a document"), nil)
		if status != expected {
			t.Fatalf("expected %d, got %d", expected, status)
		}
	}
	upload(user, 403)
	req := map[string]any{"enabled": true, "allow_users": false, "base_url": "https://api.example.com/v1", "text_model": "text-test", "api_key": "synthetic-fixture-only", "image_model": ""}
	admin.req("PUT", p("/admin/ai"), req, 204)
	upload(user, 403)
	upload(admin, 415)
	req["allow_users"] = true
	admin.req("PUT", p("/admin/ai"), req, 204)
	upload(user, 415)
}

func TestAssistantFileUpload(t *testing.T) {
	root := os.Getenv("SOCIAL_ASSISTANT_FIXTURES")
	if root == "" {
		t.Skip("local speech and OCR fixtures required")
	}
	_, admin, user, _, _ := setupWallet(t)
	server := &httptest.Server{URL: admin.base}
	admin.req("PUT", p("/admin/ai"), map[string]any{
		"enabled": true, "allow_users": true, "base_url": "https://api.example.com/v1",
		"text_model": "text-test", "api_key": "synthetic-fixture-only", "image_model": "",
	}, 204)
	// Android deliberately sends no file extension or source path.
	for _, f := range []struct{ name, kind, contains string }{
		{"text.pdf", "pdf", "Project launched"},
		{"scan.pdf", "pdf", "Запуск проекта 21 мая"},
		{"photo.png", "image", "Запуск проекта 21 мая"},
		{"jfk.wav", "audio", "fellow Americans"},
		{"sample.mp4", "video", "fellow Americans"},
	} {
		data, err := os.ReadFile(filepath.Join(root, f.name))
		if err != nil {
			t.Fatal(err)
		}
		status, out := uploadFile(t, server, user, p("/ai/extract"), "source", data, nil)
		text, _ := out["text"].(string)
		scope, _ := out["scope"].(string)
		if status != 200 || out["kind"] != f.kind || scope == "" || !strings.Contains(text, f.contains) {
			t.Fatalf("failed to extract fixture %s, status %d", f.name, status)
		}
	}
}
