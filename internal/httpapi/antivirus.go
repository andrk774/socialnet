package httpapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"

	"socialnet/internal/antivirus"
)

func antivirusError(w http.ResponseWriter, err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, antivirus.ErrEncrypted) {
		writeError(w, http.StatusUnprocessableEntity, "scan_encrypted", "Содержимое защищено паролем. Проверить файл не удалось, загрузка отменена.")
	} else if errors.Is(err, antivirus.ErrRejected) {
		writeError(w, http.StatusUnprocessableEntity, "unsafe_file", antivirus.ErrRejected.Error())
	} else if errors.Is(err, antivirus.ErrTooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "scan_limit", antivirus.ErrTooLarge.Error())
	} else {
		w.Header().Set("Retry-After", "30")
		writeError(w, http.StatusServiceUnavailable, "scan_unavailable", antivirus.ErrUnavailable.Error())
	}
	return true
}

func scanUploaded(ctx context.Context, path string, size int64, digest []byte) error {
	f, err := os.Open(path) // #nosec G304 -- path comes from the private upload spool.
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	return antivirus.ScanDigest(ctx, f, size, digest)
}

func scanFormImage(w http.ResponseWriter, r *http.Request, f io.ReadSeeker, size int64) bool {
	return !antivirusError(w, antivirus.Check(r.Context(), f, size))
}
