package httpapi

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"socialnet/internal/antivirus"
	"socialnet/internal/av"
	"socialnet/internal/s3"
	"socialnet/internal/store"
)

func TestVerifiedSnapshotSizeDigestAndCleanup(t *testing.T) {
	spool, err := av.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256([]byte("fixture"))
	doc := &store.Document{SHA256: digest[:], Size: 7}
	for _, input := range []string{"Fixture", "fixtur", "fixture!"} {
		if _, err = verifiedSnapshot(t.Context(), spool, strings.NewReader(input), doc); !errors.Is(err, errDocumentChanged) {
			t.Fatalf("%s: %v", input, err)
		}
	}
	f, err := verifiedSnapshot(t.Context(), spool, strings.NewReader("fixture"), doc)
	if err != nil {
		t.Fatal(err)
	}
	b, err := io.ReadAll(f)
	closeSnapshot(f)
	if err != nil || string(b) != "fixture" {
		t.Fatal("bad snapshot", err)
	}
	dir, _ := spool.TempDir()
	if all, err := os.ReadDir(dir); err != nil || len(all) != 0 {
		t.Fatal("leftover snapshot", err)
	}
}

func TestVerifiedDownloadsLocalAndRemote(t *testing.T) {
	t.Setenv("MANGO_ENV", "TEST")
	t.Setenv("MANGO_ANTIVIRUS_MODE", "disabled")
	ts, srv, _ := setupFull(t, 1000)
	owner := register(t, ts, "reportowner")
	data := []byte("A private report")
	status, doc := uploadFile(t, ts, owner, "/api/v1/documents", "report.txt", data, nil)
	if status != 201 || doc["sha256"] != nil || doc["SHA256"] != nil {
		t.Fatal("upload", status)
	}
	path, err := srv.avStore.Path("docs", doc["id"].(string), "file.bin")
	if err != nil {
		t.Fatal(err)
	}
	check := func(want int) {
		t.Helper()
		req, _ := http.NewRequest("GET", ts.URL+doc["url"].(string), nil)
		req.Header.Set("Authorization", "Bearer "+owner.Token)
		req.Header.Set("Range", "bytes=0-2")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != want || !strings.Contains(resp.Header.Get("Cache-Control"), "no-store") {
			t.Fatalf("status %d cache %q", resp.StatusCode, resp.Header.Get("Cache-Control"))
		}
		if want == 206 && !bytes.Equal(data[:3], b) || want == 409 && (resp.Header.Get("Content-Range") != "" || !bytes.Contains(b, []byte("document_changed"))) {
			t.Fatal("range or verdict mismatch")
		}
	}
	check(206)
	modified := bytes.Clone(data)
	modified[len(data)-1] = '!'
	if err = os.WriteFile(path, modified, 0600); err != nil {
		t.Fatal(err)
	}
	check(409)
	if c, _, _ := download(t, ts, owner, doc["url"].(string)); c != 409 {
		t.Fatalf("modified bytes served: %d", c)
	}
	for _, payload := range [][]byte{data, modified} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Range") != "" {
				t.Error("requested partial object from storage")
			}
			_, _ = w.Write(payload)
		}))
		srv.avStore.Remote = &s3.Client{Endpoint: server.URL, Bucket: "test", Region: "local", PathStyle: true}
		if bytes.Equal(payload, data) {
			check(206)
		} else {
			check(409)
		}
		server.Close()
	}
	srv.avStore.Remote = nil
}

func TestScanOutcomeExplanation(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{antivirus.ErrEncrypted, 422, "scan_encrypted"},
		{antivirus.ErrRejected, 422, "unsafe_file"},
		{antivirus.ErrTooLarge, 413, "scan_limit"},
		{antivirus.ErrUnavailable, 503, "scan_unavailable"},
	} {
		w := httptest.NewRecorder()
		if !antivirusError(w, tc.err) || w.Code != tc.status || !strings.Contains(w.Body.String(), tc.code) || (w.Header().Get("Retry-After") != "") != (tc.status == 503) {
			t.Fatalf("unexpected %s", tc.code)
		}
	}
}
