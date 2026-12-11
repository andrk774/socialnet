package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func testCollectorKeys(t *testing.T, keys map[string]string) string {
	t.Helper()
	hashes := map[string]string{}
	for product, key := range keys {
		sum := sha256.Sum256([]byte(key))
		hashes[product] = hex.EncodeToString(sum[:])
	}
	path := filepath.Join(t.TempDir(), "keys.json")
	data, _ := json.Marshal(hashes)
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("MANGO_ERROR_TRACKER_KEYS_FILE", path)
	return path
}

func TestErrorCollectorProducerKeys(t *testing.T) {
	key := strings.Repeat("a", 64)
	path := testCollectorKeys(t, map[string]string{"messenger": key})
	for _, header := range []string{"", "messenger." + key, "Bearer cloudbox." + key, "Bearer messenger." + strings.Repeat("b", 64)} {
		if _, err := collectorProduct(header); err == nil {
			t.Fatalf("accepted invalid producer")
		}
	}
	if product, err := collectorProduct("Bearer messenger." + key); err != nil || product != "messenger" {
		t.Fatalf("%s %v", product, err)
	}
	if err := os.WriteFile(path, []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := collectorProduct("Bearer messenger." + key); err == nil {
		t.Fatal("revoked producer accepted")
	}
}

func TestErrorAndroidDiagnosticMetadata(t *testing.T) {
	event, ok := androidDiagnosticEvent("SocialNet Android 16\nUser: private@example.test\nТип: java.lang.IllegalStateException\n  com.socialnet.mobile.Chat.send:42\n java.lang.Thread.run:1\nТип: java.io.IOException\n com.socialnet.mobile.Other.load:2")
	if !ok || event.Type != "java.lang.IllegalStateException" || len(event.Frames) != 1 || event.Frames[0] != "com.socialnet.mobile.Chat.send:42" {
		t.Fatal(event, ok)
	}
	if _, ok = androidDiagnosticEvent("Support text"); ok {
		t.Fatal("ordinary ticket accepted")
	}
	if _, ok = androidDiagnosticEvent("SocialNet Android 16\nТип: Error private text"); ok {
		t.Fatal("message accepted")
	}
	for _, frame := range []string{"/web/app.js:1:2", "package:cloudbox/screens/files.dart:42:3", "com.mango.backend.tasks.Worker.run:13"} {
		if !validCollectedException("worker", exceptionEvent{Type: "Error", Component: "background", Frames: []string{frame}}) {
			t.Fatal(frame)
		}
	}
}

func TestErrorCollectorGrouping(t *testing.T) {
	_, srv, _ := setupFull(t, 1000)
	key := strings.Repeat("a", 64)
	testCollectorKeys(t, map[string]string{"messenger": key, "cloudbox": key})
	request := func(product, body string, status int) {
		t.Helper()
		req := httptest.NewRequest("POST", "/api/v1/error-ingest", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+product+"."+key)
		w := httptest.NewRecorder()
		srv.errorCollect(w, req)
		if w.Code != status {
			t.Fatalf("got %d want %d: %s", w.Code, status, w.Body.String())
		}
	}
	body := `{"source":"web","event":{"type":"TypeError","component":"web","frames":["/web/app.js:2:3"]}}`
	request("messenger", body, http.StatusNoContent)
	request("messenger", body, http.StatusNoContent)
	request("cloudbox", body, http.StatusNoContent)
	request("messenger", `{"source":"android","event":{"type":"Error","component":"android","frames":[],"message":"private"}}`, http.StatusBadRequest)
	request("messenger", `{"source":"web","event":{"type":"Error","component":"web","frames":["https://example.test/?token=private"]}}`, http.StatusUnprocessableEntity)
	var groups, hits int
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*),sum(occurrences) FROM error_groups`).Scan(&groups, &hits); err != nil || groups != 2 || hits != 3 {
		t.Fatalf("%d %d %v", groups, hits, err)
	}
	var raw string
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT jsonb_agg(error_groups)::text FROM error_groups`).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(raw, "private") || strings.Contains(raw, key) {
		t.Fatal("sensitive context stored")
	}
}
