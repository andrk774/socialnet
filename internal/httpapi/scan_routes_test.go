package httpapi

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"io"
	"mime/multipart"
	"net"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"socialnet/internal/antivirus"
	"socialnet/internal/av"
)

// Consume a complete, bounded INSTREAM request. Only the loopback daemon
// is substituted. Upload spooling, digest comparison and cleanup stay real.
func readScanFixture(conn net.Conn, dst io.Writer, limit int64) bool {
	_ = conn.SetDeadline(time.Now().Add(10 * time.Second))
	reader := bufio.NewReader(conn)
	command, err := reader.ReadSlice(0)
	if err != nil || string(command) != "zINSTREAM\x00" {
		return false
	}
	var total int64
	for {
		var size uint32
		if binary.Read(reader, binary.BigEndian, &size) != nil || size > 64<<10 || total+int64(size) > limit {
			return false
		}
		if size == 0 {
			return total > 0
		}
		if _, err = io.CopyN(dst, reader, int64(size)); err != nil {
			return false
		}
		total += int64(size)
	}
}

func serveUploadScan(conn net.Conn) {
	defer conn.Close()
	if readScanFixture(conn, io.Discard, antivirus.MaxBytes) {
		_, _ = io.WriteString(conn, "stream: OK\x00")
	}
}

// The rejection test accepts only its two exact fixtures.
func serveScanFixture(conn net.Conn) {
	defer conn.Close()
	var got bytes.Buffer
	if !readScanFixture(conn, &got, 4096) {
		return
	}
	switch got.String() {
	case "Mango control sample":
		_, _ = io.WriteString(conn, "stream: Mango-Test FOUND\x00")
	case "Mango allowed sample":
		_, _ = io.WriteString(conn, "stream: OK\x00")
	default:
		_, _ = io.WriteString(conn, "stream: unexpected ERROR\x00")
	}
}

func startTestScanner(t *testing.T, scan func(net.Conn)) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			scan(conn)
		}
	}()
	t.Cleanup(func() { _ = listener.Close(); <-done })
	t.Setenv("MANGO_ANTIVIRUS_MODE", "required")
	t.Setenv("MANGO_ANTIVIRUS_ADDR", listener.Addr().String())
}

func TestScanRoutesBeforePublishing(t *testing.T) {
	needFFmpeg(t)
	ts, srv, _ := setupFullWithScanner(t, 1000, serveScanFixture)
	srv.uploadLimiter = newIPRateLimiter(100, 100)
	person := register(t, ts, "uploader")
	for _, path := range []string{"/documents", "/media", "/videos", "/stories/video", "/video-messages", "/voice", "/tracks", "/routes"} {
		status, out := uploadFile(t, ts, person, p("%s", path), "test.txt", []byte("Mango control sample"), nil)
		blocked, _ := out["error"].(map[string]any)
		if status != 422 || blocked["code"] != "unsafe_file" {
			t.Errorf("%s: %d %v", path, status, blocked)
		}
	}
	if len(items(person.req("GET", p("/documents"), nil, 200))) != 0 {
		t.Fatal("rejected file was published")
	}
	if status, _ := uploadFile(t, ts, person, p("/documents"), "test.txt", []byte("Mango allowed sample"), nil); status != 201 {
		t.Fatal("clean upload refused", status)
	}
	dir, _ := srv.avStore.TempDir()
	if files, err := os.ReadDir(dir); err != nil || len(files) > 0 {
		t.Fatalf("unremoved uploads %d (%v)", len(files), err)
	}
}
func TestScanRejectsIncompleteMultipart(t *testing.T) {
	st, err := av.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	server := &Server{avStore: st}
	for _, test := range []struct {
		files  []string
		status int
		code   string
	}{
		{[]string{""}, 400, "empty_file"},
		{[]string{"a", "b"}, 400, "multiple_files"},
		{[]string{"exceeds"}, 413, "too_large"},
	} {
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		for _, file := range test.files {
			part, err := form.CreateFormFile("file", "report.txt")
			if err != nil {
				t.Fatal(err)
			}
			if _, err = io.WriteString(part, file); err != nil {
				t.Fatal(err)
			}
		}
		if err = form.Close(); err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest("POST", "/upload", &body)
		req.ContentLength = -1
		req.Header.Set("Content-Type", form.FormDataContentType())
		res := httptest.NewRecorder()
		f, ok := server.receiveUpload(res, req, 3)
		if f != nil || ok || res.Code != test.status || !bytes.Contains(res.Body.Bytes(), []byte(test.code)) {
			t.Fatalf("unexpected result %d %s", res.Code, res.Body.String())
		}
	}
	dir, _ := st.TempDir()
	if files, err := os.ReadDir(dir); err != nil || len(files) > 0 {
		t.Fatal("unexpected temp files")
	}
}

func TestScanResumableVideoOwnershipAndRetry(t *testing.T) {
	ts := setup(t, 1000)
	owner, other := register(t, ts, "ownervideo"), register(t, ts, "othervideo")
	id := idOf(owner.req("POST", p("/resumable-videos"), map[string]any{"name": "sample.mp4", "title": "control", "size": uploadChunkSize + 5}, 201))
	req := map[string]any{"data": []byte("final")}
	path := p("/resumable-videos/%d/chunks/1", id)
	other.req("PUT", path, req, 404)
	owner.req("PUT", path, req, 200)
	owner.req("PUT", path, req, 200)
	if n := len(owner.req("GET", p("/resumable-videos/%d", id), nil, 200)["parts"].([]any)); n != 1 {
		t.Fatalf("duplicate part count %d", n)
	}
	owner.req("POST", p("/resumable-videos/%d/complete", id), nil, 409)
	owner.req("DELETE", p("/resumable-videos/%d", id), nil, 204)
}
