package httpapi

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"net/http"
	"os"

	"socialnet/internal/av"
	"socialnet/internal/store"
)

// Bound temporary disk use across local and object storage. A slow client holds
// one slot until its private snapshot is closed. Never evict an active download.
var documentSnapshots = make(chan struct{}, 3)
var errDocumentChanged = errors.New("document integrity check failed")

func (s *Server) openDocument(ctx context.Context, id string) (io.ReadCloser, error) {
	if s.avStore.Remote == nil {
		path, err := s.avStore.Path("docs", id, "file.bin")
		if err != nil {
			return nil, err
		}
		return os.Open(path) // #nosec G304 -- strict UUID and fixed filename in av.Store.Path
	}
	key, err := s.avStore.Key("docs", id, "file.bin")
	if err != nil {
		return nil, err
	}
	// The database binds a whole object to its digest, never a byte range.
	obj, err := s.avStore.Remote.Get(ctx, key, "")
	if err != nil {
		return nil, err
	}
	if obj.Status != http.StatusOK || obj.ContentRange != "" {
		_ = obj.Body.Close()
		return nil, errDocumentChanged
	}
	return obj.Body, nil
}

func closeSnapshot(f *os.File) {
	_ = f.Close()
	_ = os.Remove(f.Name()) // #nosec G703 -- only files created below via os.CreateTemp
}

// Check the exact bytes that ServeContent will read. A second open on the
// original pathname, or a second S3 request, could return a different object.
func verifiedSnapshot(ctx context.Context, spool *av.Store, src io.Reader, doc *store.Document) (*os.File, error) {
	if doc.Size <= 0 || doc.Size > 2*maxDocBytes || len(doc.SHA256) != sha256.Size {
		return nil, errDocumentChanged
	}
	dir, err := spool.TempDir()
	if err != nil {
		return nil, err
	}
	f, err := os.CreateTemp(dir, "verified-*")
	if err != nil {
		return nil, err
	}
	sum := sha256.New()
	n, err := io.Copy(io.MultiWriter(f, sum), io.LimitReader(src, doc.Size+1))
	if err == nil {
		err = ctx.Err()
	}
	if err == nil && (n != doc.Size || !bytes.Equal(sum.Sum(nil), doc.SHA256)) {
		err = errDocumentChanged
	}
	if err == nil {
		_, err = f.Seek(0, io.SeekStart)
	}
	if err != nil {
		closeSnapshot(f)
		return nil, err
	}
	return f, nil
}
