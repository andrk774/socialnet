package androidrelease

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func draft(t *testing.T, s Store, body string) Release {
	t.Helper()
	dir := s.bucket(false)
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	a := Release{PackageName: Package, VersionCode: 22, VersionName: "0.2.7", Channel: "release", Signer: strings.Repeat("e", 64), SHA: fmt.Sprintf("%x", sha256.Sum256([]byte(body))), Size: int64(len(body)), MinSDK: 26}
	if err := os.WriteFile(filepath.Join(dir, a.SHA+".apk"), []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	if err := writeIndex(dir, a, false); err != nil {
		t.Fatal(err)
	}
	return a
}
func TestApprovalVisibilityAndRanges(t *testing.T) {
	ctx := t.Context()
	s := Store{Dir: t.TempDir(), Origin: "https://standalone.example"}
	a := draft(t, s, "abcdef")
	request := func(name, rg, tag string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		r := httptest.NewRequest("GET", Prefix+name, nil)
		if rg != "" {
			r.Header.Set("Range", rg)
		}
		if tag != "" {
			r.Header.Set("If-Range", tag)
		}
		s.Serve(rec, r, name)
		return rec
	}
	for _, name := range []string{a.SHA + ".apk", "release.json", "debug.json", "../pending/release.json"} {
		if request(name, "", "").Code != 404 {
			t.Fatal(name)
		}
	}
	if _, err := s.Commit(ctx, "release", strings.Repeat("a", 64), "wrong", false); !errors.Is(err, ErrStale) {
		t.Fatal(err)
	}
	published, err := s.Commit(ctx, "release", a.SHA, "update", false)
	if err != nil || published.URL != s.Origin+Prefix+a.SHA+".apk" {
		t.Fatal(err)
	}
	if request("debug.json", "", "").Code != 404 {
		t.Fatal("wrong channel")
	}
	var info Release
	if err = json.Unmarshal(request("release.json", "", "").Body.Bytes(), &info); err != nil || info.Notes != "update" {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		rg, tag string
		code    int
		want    string
	}{
		{"bytes=2-", "\"" + a.SHA + "\"", 206, "cdef"}, {"bytes=2-", "\"other\"", 200, "abcdef"}, {"bytes=6-", "", 416, ""},
	} {
		res := request(a.SHA+".apk", tc.rg, tc.tag)
		if res.Code != tc.code || tc.want != "" && res.Body.String() != tc.want {
			t.Fatalf("%d %s", res.Code, res.Body.String())
		}
	}
	if err = s.validate(ctx, "release", a); !errors.Is(err, ErrVersion) {
		t.Fatal(err)
	}
	a.Signer = strings.Repeat("a", 64)
	if err = s.validate(ctx, "release", a); !errors.Is(err, ErrSigner) {
		t.Fatal(err)
	}
	if err = s.validate(ctx, "debug", a); !errors.Is(err, ErrChannel) {
		t.Fatal(err)
	}
}
func TestCatalogContinuity(t *testing.T) {
	var code = 21
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != Prefix+"release.json" || r.Header.Get("Authorization") != "" || r.Header.Get("Cookie") != "" {
			t.Error("unexpected request")
		}
		_ = json.NewEncoder(w).Encode(Release{PackageName: Package, VersionCode: code, SHA: strings.Repeat("b", 64)})
	}))
	defer origin.Close()
	s := Store{Dir: t.TempDir(), Portal: origin.URL, Pins: map[string]string{"release": strings.Repeat("e", 64)}}
	a := draft(t, s, "abcdef")
	if err := s.validate(t.Context(), "release", a); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Commit(t.Context(), "release", a.SHA, "go", true); err != nil {
		t.Fatal(err)
	}
	status, err := s.Status(t.Context(), "release")
	if err != nil || status.Current.VersionCode != 21 || status.Draft != nil {
		t.Fatal(err)
	}
	origin.Close()
	if err = s.validate(t.Context(), "release", a); !errors.Is(err, ErrPortal) {
		t.Fatal(err)
	}
}
func TestDraftIntegrityAndScanner(t *testing.T) {
	s := Store{Dir: t.TempDir()}
	a := draft(t, s, "abcdef")
	if err := os.WriteFile(filepath.Join(s.bucket(false), a.SHA+".apk"), []byte("ghijkl"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Commit(t.Context(), "release", a.SHA, "bad", false); !errors.Is(err, ErrStale) {
		t.Fatal(err)
	}
	t.Setenv("MANGO_ENV", "PROD")
	t.Setenv("MANGO_ANTIVIRUS_MODE", "disabled")
	if _, err := s.Stage(t.Context(), "release", strings.NewReader("not apk")); err == nil || errors.Is(err, ErrAPK) {
		t.Fatal("must scan before parsing")
	}
	if current, err := s.current(t.Context(), "release"); err != nil || current != nil {
		t.Fatal("publication on failure")
	}
}

func TestSignedAndroidAPKs(t *testing.T) {
	dir := os.Getenv("TEST_ANDROID_APKS")
	if dir == "" {
		t.Skip("optional public Android reference APKs")
	}
	t.Setenv("MANGO_ENV", "TEST")
	t.Setenv("MANGO_ANTIVIRUS_MODE", "disabled")
	s := Store{Dir: t.TempDir(), Origin: "https://standalone.example"}
	upload := func(ctx context.Context, channel, path string) (Release, error) {
		f, err := os.Open(filepath.Join(dir, path))
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		return s.Stage(ctx, channel, io.Reader(f))
	}
	for _, v := range []struct{ channel, file string }{{"debug", "test-old.apk"}, {"release", "release-old.apk"}} {
		a, e := upload(t.Context(), v.channel, v.file)
		if e != nil || a.VersionCode != 21 || a.VersionName != "0.2.6" || a.MinSDK != 26 || a.Channel != v.channel || len(a.Signer) != 64 {
			t.Fatal(v.channel, e)
		}
		if _, e = s.Commit(t.Context(), v.channel, a.SHA, "test", false); e != nil {
			t.Fatal(e)
		}
		if _, e = upload(t.Context(), v.channel, v.file); !errors.Is(e, ErrVersion) {
			t.Fatal(e)
		}
	}
	if _, err := upload(t.Context(), "debug", "release-old.apk"); !errors.Is(err, ErrChannel) {
		t.Fatal(err)
	}
	if _, err := upload(t.Context(), "release", "kit54-release/SocialNet-0.2.7-22-unsigned.apk"); !errors.Is(err, ErrSigner) {
		t.Fatal(err)
	}
}
