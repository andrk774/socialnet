package androidrelease

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"socialnet/internal/antivirus"
)

const Prefix = "/static/downloads/android/"

var (
	ErrBusy    = errors.New("another update is in progress")
	ErrVersion = errors.New("version must increase")
	ErrChannel = errors.New("wrong channel")
	ErrStale   = errors.New("draft changed")
	ErrPortal  = errors.New("catalog unavailable")
	Digest     = regexp.MustCompile("^[0-9a-f]{64}$")
	writer     sync.Mutex
)

func Channel(s string) bool { return s == "debug" || s == "release" }

type Store struct {
	Dir, Origin, Portal string
	Pins                map[string]string
	// Policies apply to a specific verified artifact. They run before exposing
	// its manifest and again on each matching manifest/APK request.
	BeforePublish func(context.Context, Release) error
	AllowDownload func(*http.Request, Release, bool) (bool, error)
}
type Status struct {
	Current *Release `json:"current"`
	Draft   *Release `json:"draft"`
}

func (s Store) bucket(public bool) string {
	if public {
		return filepath.Join(s.Dir, "published")
	}
	return filepath.Join(s.Dir, "pending")
}

// Published returns only the artifact served by this instance. Remote catalog
// entries cannot be controlled by the local distribution policy.
func (s Store) Published(channel string) (*Release, error) { return s.read(channel, true) }

func (s Store) read(channel string, public bool) (*Release, error) {
	if !Channel(channel) {
		return nil, ErrChannel
	}
	dir := s.bucket(public)
	data, err := os.ReadFile(filepath.Join(dir, channel+".json")) // #nosec G304 -- channel is allowlisted.
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var a Release
	if json.Unmarshal(data, &a) != nil || a.PackageName != Package || a.Channel != channel || !Digest.MatchString(a.SHA) || !Digest.MatchString(a.Signer) || a.Size < 1 {
		return nil, ErrAPK
	}
	info, err := os.Stat(filepath.Join(dir, a.SHA+".apk"))
	if err != nil || !info.Mode().IsRegular() || info.Size() != a.Size {
		return nil, ErrAPK
	}
	return &a, nil
}

// An explicitly configured ecosystem can already have releases in Mango Store.
// The client has no cookies, credentials or redirects. Standalone never calls it.
func (s Store) current(ctx context.Context, channel string) (*Release, error) {
	local, err := s.read(channel, true)
	if err != nil || s.Portal == "" {
		return local, err
	}
	req, err := http.NewRequestWithContext(ctx, "GET", strings.TrimRight(s.Portal, "/")+Prefix+channel+".json", nil)
	if err != nil {
		return nil, ErrPortal
	}
	client := http.Client{Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req) // #nosec G704 -- base URL is operator configured, channel is allowlisted.
	if err != nil {
		return nil, ErrPortal
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == 404 && local == nil {
		return nil, nil
	}
	var remote Release
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 65536)).Decode(&remote) != nil || remote.PackageName != Package || remote.VersionCode < 1 || !Digest.MatchString(remote.SHA) {
		return nil, ErrPortal
	}
	remote.Channel = channel
	remote.Signer = s.Pins[channel]
	remote.URL = s.Origin + Prefix + remote.SHA + ".apk"
	if local != nil {
		if local.VersionCode > remote.VersionCode || local.VersionCode == remote.VersionCode && local.SHA != remote.SHA {
			return nil, ErrPortal
		}
		if local.VersionCode == remote.VersionCode {
			return local, nil
		}
	}
	return &remote, nil
}
func (s Store) Status(ctx context.Context, channel string) (Status, error) {
	a, err := s.current(ctx, channel)
	if err != nil {
		return Status{}, err
	}
	b, err := s.read(channel, false)
	if err != nil {
		return Status{}, err
	}
	if b != nil && a != nil && a.SHA == b.SHA {
		b = nil
	}
	return Status{a, b}, nil
}

func (s Store) validate(ctx context.Context, channel string, a Release) error {
	if !Channel(channel) || a.Channel != channel {
		return ErrChannel
	}
	old, err := s.current(ctx, channel)
	if err != nil {
		return err
	}
	pin := strings.ToLower(strings.TrimSpace(s.Pins[channel]))
	if s.Portal != "" && !Digest.MatchString(pin) {
		return ErrSigner
	}
	if pin != "" && a.Signer != pin {
		return ErrSigner
	}
	if old != nil {
		if old.Signer != a.Signer {
			return ErrSigner
		}
		if old.VersionCode >= a.VersionCode {
			return ErrVersion
		}
	}
	return nil
}

func writeIndex(dir string, a Release, public bool) error {
	f, err := os.CreateTemp(dir, ".index-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	defer func() { _ = f.Close() }()
	if err = json.NewEncoder(f).Encode(a); err != nil {
		return err
	}
	if public {
		if err = f.Chmod(0644); err != nil {
			return err
		}
	} // #nosec G302 -- published metadata only.
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), filepath.Join(dir, a.Channel+".json"))
}

func (s Store) Stage(ctx context.Context, channel string, body io.Reader) (Release, error) {
	if !Channel(channel) {
		return Release{}, ErrChannel
	}
	if !writer.TryLock() {
		return Release{}, ErrBusy
	}
	defer writer.Unlock()
	dir := s.bucket(false)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return Release{}, err
	}
	old, err := s.read(channel, false)
	if err != nil {
		return Release{}, err
	}
	f, err := os.CreateTemp(dir, ".upload-*")
	if err != nil {
		return Release{}, err
	}
	defer func() { _ = f.Close(); _ = os.Remove(f.Name()) }()
	capacity, err := uploadCapacity(dir)
	if err != nil {
		return Release{}, err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(f, h), io.LimitReader(body, min(capacity, antivirus.MaxBytes)+1))
	if err != nil {
		return Release{}, err
	}
	if n > capacity {
		return Release{}, syscall.ENOSPC
	}
	if n > antivirus.MaxBytes {
		return Release{}, antivirus.ErrTooLarge
	}
	if n == 0 {
		return Release{}, ErrAPK
	}
	if err = f.Sync(); err != nil {
		return Release{}, err
	}
	if err = antivirus.Check(ctx, f, n); err != nil {
		return Release{}, err
	}
	if err = f.Close(); err != nil {
		return Release{}, err
	}
	a, err := Inspect(f.Name())
	if err != nil {
		return Release{}, err
	}
	a.Size = n
	a.SHA = fmt.Sprintf("%x", h.Sum(nil))
	if err = s.validate(ctx, channel, a); err != nil {
		return Release{}, err
	}
	if err = ctx.Err(); err != nil {
		return Release{}, err
	}
	target := filepath.Join(dir, a.SHA+".apk")
	if err = os.Rename(f.Name(), target); err != nil {
		return Release{}, err
	}
	if err = writeIndex(dir, a, false); err != nil {
		if old == nil || old.SHA != a.SHA {
			_ = os.Remove(target)
		}
		return Release{}, err
	}
	if old != nil && old.SHA != a.SHA {
		_ = os.Remove(filepath.Join(dir, old.SHA+".apk"))
	}
	return a, nil
}

func (s Store) Commit(ctx context.Context, channel, sha, notes string, discard bool) (*Release, error) {
	if !writer.TryLock() {
		return nil, ErrBusy
	}
	defer writer.Unlock()
	a, err := s.read(channel, false)
	if err != nil {
		return nil, err
	}
	if a == nil || sha != a.SHA {
		return nil, ErrStale
	}
	pending := s.bucket(false)
	file := filepath.Join(pending, a.SHA+".apk")
	if !discard {
		if err = s.validate(ctx, channel, *a); err != nil {
			return nil, err
		}
		f, e := os.Open(file) // #nosec G304 -- SHA from verified draft index.
		if e != nil {
			return nil, e
		}
		defer func() { _ = f.Close() }()
		h := sha256.New()
		if _, e = io.Copy(h, f); e != nil || fmt.Sprintf("%x", h.Sum(nil)) != a.SHA {
			return nil, ErrStale
		}
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		dir := s.bucket(true)
		if err = os.MkdirAll(dir, 0755); err != nil {
			return nil, err
		} // #nosec G301 -- public files only.
		old, e := s.read(channel, true)
		if e != nil {
			return nil, e
		}
		target := filepath.Join(dir, a.SHA+".apk")
		// A hard link leaves the verified draft in place until the public index swap succeeds.
		if err = os.Link(file, target); err != nil {
			info1, e1 := os.Stat(file)
			info2, e2 := os.Stat(target)
			if e1 != nil || e2 != nil || !os.SameFile(info1, info2) {
				return nil, err
			}
		}
		if err = f.Chmod(0644); err != nil {
			return nil, err
		} // #nosec G302 -- the signed APK is intentionally public.
		a.URL = strings.TrimRight(s.Origin, "/") + Prefix + a.SHA + ".apk"
		a.Notes = notes
		a.Updated = time.Now().UTC().Format(time.RFC3339)
		if s.BeforePublish != nil {
			if err = s.BeforePublish(ctx, *a); err != nil {
				_ = os.Remove(target)
				return nil, err
			}
		}
		if err = writeIndex(dir, *a, true); err != nil {
			_ = os.Remove(target)
			return nil, err
		}
		if old != nil && old.SHA != a.SHA {
			_ = os.Remove(filepath.Join(dir, old.SHA+".apk"))
		}
	}
	if err = os.Remove(filepath.Join(pending, channel+".json")); err != nil && discard {
		return nil, err
	}
	if err == nil {
		_ = os.Remove(file)
	}
	return a, nil
}

func (s Store) Serve(w http.ResponseWriter, r *http.Request, name string) {
	w.Header().Set("Cache-Control", "no-store")
	for _, channel := range []string{"debug", "release"} {
		a, err := s.read(channel, true)
		if err != nil {
			http.Error(w, "unavailable", http.StatusServiceUnavailable)
			return
		}
		if a == nil {
			continue
		}
		manifest := name == channel+".json"
		if !manifest && name != a.SHA+".apk" {
			continue
		}
		if s.AllowDownload != nil {
			allowed, err := s.AllowDownload(r, *a, manifest)
			if err != nil {
				http.Error(w, "unavailable", http.StatusServiceUnavailable)
				return
			}
			if !allowed {
				http.NotFound(w, r)
				return
			}
		}
		if manifest {
			w.Header().Set("Content-Type", "application/json")
			if r.Method != http.MethodHead {
				_ = json.NewEncoder(w).Encode(a)
			}
			return
		}
		f, err := os.Open(filepath.Join(s.bucket(true), a.SHA+".apk")) // #nosec G304 -- only a published SHA can be resolved.
		if err != nil {
			http.Error(w, "unavailable", http.StatusServiceUnavailable)
			return
		}
		defer func() { _ = f.Close() }()
		w.Header().Set("Content-Type", "application/vnd.android.package-archive")
		w.Header().Set("ETag", strconv.Quote(a.SHA))
		http.ServeContent(w, r, name, time.Time{}, f)
		return
	}
	http.NotFound(w, r)
}
