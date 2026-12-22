package av

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// Only sample renditions produced by the video worker. Never open an upload,
// a playlist or a URL supplied by a viewer. Limit concurrent CPU and disk use.
var summarySlot = make(chan struct{}, 1)

type SummaryMedia struct {
	Speech string
	Screen string
}

func (s *Store) SummaryMedia(ctx context.Context, id string, seconds int, speech bool) SummaryMedia {
	var result SummaryMedia
	if s == nil || seconds < 1 || seconds > 1800 {
		return result
	}
	select {
	case summarySlot <- struct{}{}:
		defer func() { <-summarySlot }()
	default:
		return result
	}
	ctx, cancel := context.WithTimeout(ctx, 36*time.Second)
	defer cancel()
	model := os.Getenv("SOCIAL_SUMMARY_WHISPER_MODEL")
	_, voiceErr := exec.LookPath("whisper-cli")
	speech = speech && filepath.IsAbs(model) && voiceErr == nil
	_, ocrErr := exec.LookPath("tesseract")
	if ocrErr != nil && !speech {
		return result
	}
	dir, err := os.MkdirTemp("", "socialnet-summary-")
	if err != nil {
		return result
	}
	defer func() { _ = os.RemoveAll(dir) }()
	var video string
	for _, name := range []string{"360p.mp4", "720p.mp4"} {
		if path, err := s.summaryInput(ctx, dir, id, name, 64<<20); err == nil {
			video = path
			break
		}
	}
	if ocrErr == nil {
		ocrCtx, stop := context.WithTimeout(ctx, 12*time.Second)
		if video != "" {
			for _, fraction := range []float64{.12, .5, .86} {
				if ocrCtx.Err() != nil {
					break
				}
				frame := filepath.Join(dir, "frame.jpg")
				_ = os.Remove(frame)
				if PosterAt(ocrCtx, video, frame, float64(seconds)*fraction) == nil {
					result.Screen += summaryOCR(ocrCtx, frame) + "\n"
				}
			}
		}
		if strings.TrimSpace(result.Screen) == "" && ocrCtx.Err() == nil {
			if poster, e := s.summaryInput(ocrCtx, dir, id, "poster.jpg", 4<<20); e == nil {
				result.Screen = summaryOCR(ocrCtx, poster)
			}
		}
		stop()
	}
	if speech && video != "" && ctx.Err() == nil {
		audio := filepath.Join(dir, "speech.wav")
		if summaryAudio(ctx, video, audio, seconds) == nil {
			result.Speech = summaryCommand(ctx, "whisper-cli", "-m", model, "-f", audio, "-l", "auto", "-nt", "-np", "-ng", "-t", "2")
		}
	}
	return result
}

func summaryOCR(ctx context.Context, image string) string {
	return screenLines(summaryCommand(ctx, "tesseract", image, "stdout", "-l", "rus+eng", "--psm", "11", "-c", "tessedit_create_tsv=1"))
}

// Sparse OCR often turns moving objects into isolated letters. Keep entire
// confident lines, never stitch words across boxes or omit a negation.
func screenLines(tsv string) string {
	var lines, words []string
	var key string
	var letters int
	var score float64
	var uncertain bool
	flush := func() {
		if !uncertain && letters >= 4 && score >= 70*float64(len(words)) {
			lines = append(lines, strings.Join(words, " "))
		}
		words, letters, score, uncertain = nil, 0, 0, false
	}
	for _, row := range strings.Split(tsv, "\n") {
		fields := strings.SplitN(row, "\t", 12)
		if len(fields) != 12 || fields[0] != "5" {
			continue
		}
		line := strings.Join(fields[1:5], "/")
		if key != line {
			flush()
			key = line
		}
		confidence, err := strconv.ParseFloat(fields[10], 64)
		if err != nil || confidence < 40 || confidence > 100 {
			uncertain = true
		}
		score += confidence
		words = append(words, fields[11])
		for _, r := range fields[11] {
			if unicode.IsLetter(r) {
				letters++
			}
		}
	}
	flush()
	return strings.Join(lines, "\n")
}

// Use local files in place. Bound remote copies, even for an unknown length.
func (s *Store) summaryInput(ctx context.Context, dir, id, name string, limit int64) (string, error) {
	if s.Remote == nil {
		p, err := s.Path("videos", id, name)
		if err != nil {
			return "", err
		}
		info, err := os.Stat(p)
		if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
			return "", ErrNotFound
		}
		return p, nil
	}
	key, err := s.Key("videos", id, name)
	if err != nil {
		return "", err
	}
	obj, err := s.Remote.Get(ctx, key, "")
	if err != nil {
		return "", err
	}
	defer func() { _ = obj.Body.Close() }()
	if obj.ContentLength > limit {
		return "", ErrTooLong
	}
	f, err := os.CreateTemp(dir, "media-*")
	if err != nil {
		return "", err
	}
	n, err := io.Copy(f, io.LimitReader(obj.Body, limit+1))
	closeErr := f.Close()
	if err != nil || closeErr != nil || n == 0 || n > limit {
		_ = os.Remove(f.Name())
		return "", errSummaryMedia
	}
	return f.Name(), nil
}

var errSummaryMedia = errors.New("summary input unavailable")

// Suppress low-frequency rumble and lift quiet speech with bounded gain.
const speechFilter = "highpass=f=70,dynaudnorm=f=150:g=7:m=10:p=0.90:b=1"

// At most one minute, spread across the video for long recordings.
func summaryAudio(ctx context.Context, video, out string, seconds int) error {
	args := append(baseArgs(), "-nostdin", "-y")
	if seconds <= 60 {
		args = append(args, "-f", "mov", "-i", "file:"+video, "-t", "60", "-map", "0:a:0")
	} else {
		for i, start := range []int{0, (seconds - 20) / 2, seconds - 20} {
			if i > 0 {
				args = append(args, "-protocol_whitelist", "file")
			}
			args = append(args, "-ss", strconv.Itoa(start), "-t", "20", "-f", "mov", "-i", "file:"+video)
		}
		args = append(args, "-filter_complex", "[0:a:0][1:a:0][2:a:0]concat=n=3:v=0:a=1,"+speechFilter+"[speech]", "-map", "[speech]", "-t", "60")
	}
	if seconds <= 60 {
		args = append(args, "-af", speechFilter)
	}
	args = append(args, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-map_metadata", "-1", "-f", "wav", "file:"+out)
	_, err := run(ctx, 6*time.Second, "ffmpeg", args...)
	return err
}

func summaryCommand(ctx context.Context, program string, args ...string) string {
	switch program {
	case "tesseract", "whisper-cli":
	default:
		return ""
	}
	cmd := exec.CommandContext(ctx, program, args...) // #nosec G204 G702 -- allowlisted OCR/ASR executable, argv without a shell, server-selected paths
	cmd.Env = []string{"PATH=" + os.Getenv("PATH"), "OMP_THREAD_LIMIT=1"}
	if prefix := os.Getenv("TESSDATA_PREFIX"); prefix != "" && program == "tesseract" {
		cmd.Env = append(cmd.Env, "TESSDATA_PREFIX="+prefix)
	}
	out, err := cmd.Output()
	if err != nil || len(out) > 64<<10 {
		return ""
	}
	return strings.TrimSpace(string(out))
}
