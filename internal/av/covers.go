package av

import (
	"context"
	"image"
	"io"
	"os"
	"socialnet/internal/media"
)

// CoverDimensions reads only the validated stored image header, never a URL supplied by a client.
func (s *Store) CoverDimensions(ctx context.Context, id, version string) (int, int, error) {
	name := "poster.jpg"
	if version != "" {
		name = "cover-" + version + "-original.jpg"
	}
	var reader io.ReadCloser
	if s.Remote != nil {
		key, err := s.Key("tracks", id, name)
		if err != nil {
			return 0, 0, err
		}
		obj, err := s.Remote.Get(ctx, key, "")
		if err != nil {
			return 0, 0, err
		}
		reader = obj.Body
	} else {
		path, err := s.Path("tracks", id, name)
		if err != nil {
			return 0, 0, err
		}
		file, err := os.Open(path) // #nosec G304 -- Store.Path validates UUID and cover filename under the configured media root.
		if err != nil {
			return 0, 0, err
		}
		reader = file
	}
	defer func() { _ = reader.Close() }()
	cfg, _, err := image.DecodeConfig(io.LimitReader(reader, media.MaxBytes))
	return cfg.Width, cfg.Height, err
}

// SaveCover writes all versioned variants before the DB pointer is updated.
func (s *Store) SaveCover(ctx context.Context, id string, cover *media.CoverVariants) error {
	for size, data := range map[string][]byte{"original": cover.Original, "large": cover.Large, "thumb": cover.Thumb} {
		name := "cover-" + cover.Version + "-" + size + ".jpg"
		path, err := s.Path("tracks", id, name)
		if err != nil {
			return err
		}
		if s.Remote != nil {
			key, err := s.Key("tracks", id, name)
			if err != nil {
				return err
			}
			if err = s.Remote.Put(ctx, key, data, "image/jpeg"); err != nil {
				return err
			}
			continue
		}
		dir, err := s.Dir("tracks", id)
		if err != nil {
			return err
		}
		if err = os.MkdirAll(dir, 0o750); err != nil {
			return err
		}
		if err = writeCoverFile(dir, path, data); err != nil {
			return err
		}
	}
	return nil
}

func writeCoverFile(dir, path string, data []byte) error {
	f, err := os.CreateTemp(dir, "cover-tmp-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	if _, err = f.Write(data); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}
