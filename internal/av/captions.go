package av

import (
	"context"
	"errors"
	"os"
	"time"
)

// RemoveCaptionAudio removes only the temporary transcription input, never video renditions.
func (s *Store) RemoveCaptionAudio(ctx context.Context, id string) error {
	if s.Remote != nil {
		key, err := s.Key("videos", id, "audio.mp3")
		if err != nil {
			return err
		}
		return s.Remote.Delete(ctx, key)
	}
	path, err := s.Path("videos", id, "audio.mp3")
	if err != nil {
		return err
	}
	err = os.Remove(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

// ExtractCaptionAudio accepts the already sniffed container, never a remote URL.
// Mono 64 kbit/s keeps the 30 minute maximum well below the provider's 25 MB limit.
func ExtractCaptionAudio(ctx context.Context, src, format, dst string) error {
	if format != "mov" && format != "matroska" {
		return ErrUnsupported
	}
	args := append(baseArgs(), "-nostdin", "-y", "-f", format, "-i", "file:"+src, "-map", "0:a:0", "-vn", "-sn", "-dn", "-map_metadata", "-1", "-t", "1800", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", dst)
	_, err := run(ctx, 3*time.Minute, "ffmpeg", args...)
	return err
}
