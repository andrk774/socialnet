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

// ClipMix refers only to local, previously transcoded inputs. Layout selects
// a fixed graph. User-supplied text is never interpolated into a filter.
type ClipMix struct {
	Layout                 string
	Second                 string
	Music                  string
	Start, End, MusicStart float64
}

func (m ClipMix) Valid() bool {
	if !validSecond(m.Start) || !validSecond(m.End) || m.End <= m.Start || m.End-m.Start > 180 ||
		!validSecond(m.MusicStart) || m.Music == "" && m.MusicStart != 0 {
		return false
	}
	switch m.Layout {
	case "mirror", "mono", "portrait":
		return m.Second == "" && m.Music == ""
	case "duet", "reaction":
		return m.Second != ""
	case "soundtrack":
		return m.Second == "" && m.Music != ""
	}
	return false
}

func ComposeClip(ctx context.Context, in, out string, m ClipMix) error {
	if !m.Valid() {
		return errors.New("invalid clip layout")
	}
	seconds := func(v float64) string { return strconv.FormatFloat(v, 'f', 3, 64) }
	args := append(baseArgs(), "-nostdin", "-y", "-ss", seconds(m.Start), "-f", "mov", "-i", "file:"+in)
	musicIndex := 1
	if m.Second != "" {
		args = append(args, "-protocol_whitelist", "file", "-f", "mov", "-i", "file:"+m.Second)
		musicIndex++
	}
	if m.Music != "" {
		args = append(args, "-protocol_whitelist", "file", "-ss", seconds(m.MusicStart), "-f", "mp3", "-i", "file:"+m.Music)
	}
	switch m.Layout {
	case "mirror", "mono", "portrait":
		filters := map[string]string{
			"mirror":   "hflip",
			"mono":     "hue=s=0",
			"portrait": "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1",
		}
		args = append(args, "-map", "0:v:0", "-vf", filters[m.Layout])
	case "duet":
		const fit = "scale=360:640:force_original_aspect_ratio=decrease,pad=360:640:(ow-iw)/2:(oh-ih)/2,setsar=1"
		args = append(args, "-filter_complex", "[0:v:0]"+fit+"[left];[1:v:0]"+fit+"[right];[left][right]hstack=inputs=2:shortest=1[v]", "-map", "[v]")
	case "reaction":
		args = append(args, "-filter_complex", "[0:v:0]scale=720:-2,setsar=1[main];[1:v:0]scale=180:180:force_original_aspect_ratio=increase,crop=180:180,setsar=1[face];[main][face]overlay=W-w-16:H-h-16:shortest=1[v]", "-map", "[v]")
	default:
		args = append(args, "-map", "0:v:0")
	}
	if m.Music != "" {
		args = append(args, "-map", strconv.Itoa(musicIndex)+":a:0")
	} else if m.Second == "" {
		args = append(args, "-map", "0:a:0?")
	} else {
		// Retain a voice from either video even when one was recorded silently.
		first, err := ProbeFile(ctx, in)
		if err != nil {
			return err
		}
		second, err := ProbeFile(ctx, m.Second)
		if err != nil {
			return err
		}
		switch {
		case first.Audio() != nil && second.Audio() != nil:
			args = append(args, "-filter_complex", "[0:a:0][1:a:0]amix=inputs=2:duration=longest[a]", "-map", "[a]")
		case second.Audio() != nil:
			args = append(args, "-map", "1:a:0")
		case first.Audio() != nil:
			args = append(args, "-map", "0:a:0")
		}
	}
	args = append(args, "-t", seconds(m.End-m.Start), "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-map_metadata", "-1", "-movflags", "+faststart", "-f", "mp4", "file:"+out)
	_, err := run(ctx, 5*time.Minute, "ffmpeg", args...)
	return err
}
