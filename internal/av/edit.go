package av

import (
	"context"
	"errors"
	"math"
	"strconv"
	"time"
)

func validSecond(n float64) bool { return !math.IsNaN(n) && !math.IsInf(n, 0) && n >= 0 && n <= 1800 }
func TrimVideo(ctx context.Context, in, out string, start, end float64) error {
	if !validSecond(start) || !validSecond(end) || end <= start {
		return errors.New("invalid clip range")
	}
	args := append(baseArgs(), "-nostdin", "-y", "-ss", strconv.FormatFloat(start, 'f', 3, 64), "-f", "mov", "-i", "file:"+in,
		"-t", strconv.FormatFloat(end-start, 'f', 3, 64), "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-map_metadata", "-1", "-movflags", "+faststart", "-f", "mp4", "file:"+out)
	_, err := run(ctx, 5*time.Minute, "ffmpeg", args...)
	return err
}
func PosterAt(ctx context.Context, in, out string, at float64) error {
	if !validSecond(at) {
		return errors.New("invalid frame time")
	}
	args := append(baseArgs(), "-nostdin", "-y", "-ss", strconv.FormatFloat(at, 'f', 3, 64), "-f", "mov", "-i", "file:"+in, "-frames:v", "1", "-vf", "scale=-2:'min(720,ih)'", "-map_metadata", "-1", "-f", "image2", "file:"+out)
	_, err := run(ctx, time.Minute, "ffmpeg", args...)
	return err
}
