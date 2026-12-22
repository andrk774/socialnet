package av

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	_ "image/png"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"socialnet/internal/rag"
)

// A separate, short-lived extraction for a file explicitly selected by the
// current user. No library entry, remote transcription, history or index.
type AssistantExtract struct {
	Kind  string `json:"kind"`
	Text  string `json:"text"`
	Scope string `json:"scope"`
}

var ErrNoAssistantText = errors.New("no readable text")
var ErrAssistantBusy = errors.New("local analysis in progress")

func ExtractForAssistant(ctx context.Context, data []byte) (AssistantExtract, error) {
	var result AssistantExtract
	if len(data) == 0 || len(data) > rag.MaxFile {
		return result, ErrUnsupported
	}
	select {
	case summarySlot <- struct{}{}:
		defer func() { <-summarySlot }()
	default:
		return result, ErrAssistantBusy
	}
	dir, err := os.MkdirTemp("", "social-assistant-")
	if err != nil {
		return result, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	ctx, stop := context.WithTimeout(ctx, 70*time.Second)
	defer stop()
	input := filepath.Join(dir, "source")
	// #nosec G703 -- input is a fixed basename in an os.MkdirTemp private directory.
	if err = os.WriteFile(input, data, 0600); err != nil {
		return result, err
	}

	switch {
	case bytes.HasPrefix(data, []byte("%PDF-")):
		result.Kind = "pdf"
		result.Scope = "Текстовый слой первых 100 страниц PDF"
		result.Text, err = rag.Extract(ctx, "pdf", data)
		if err != nil {
			return result, ErrCorrupt
		}
		if strings.TrimSpace(result.Text) == "" {
			result.Scope = "Распознавание первых трёх страниц скана"
			// #nosec G204 -- fixed executable and arguments; input/output paths are generated locally.
			cmd := exec.CommandContext(ctx, "pdftoppm", "-f", "1", "-l", "3", "-scale-to", "1600", "-jpeg", input, filepath.Join(dir, "page"))
			cmd.Env = []string{"LANG=C.UTF-8"}
			if err = cmd.Run(); err != nil {
				return result, ErrCorrupt
			}
			pages, _ := filepath.Glob(filepath.Join(dir, "page-*.jpg"))
			for _, page := range pages {
				if text := summaryOCR(ctx, page); text != "" {
					result.Text += text + "\n"
				}
			}
		}
	case bytes.HasPrefix(data, []byte{0xff, 0xd8}), bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")):
		result.Kind = "image"
		result.Scope = "Текст с изображения"
		cfg, format, e := image.DecodeConfig(bytes.NewReader(data))
		if e != nil || (format != "jpeg" && format != "png") || cfg.Width > 8192 || cfg.Height > 8192 || int64(cfg.Width)*int64(cfg.Height) > 16000000 {
			return result, ErrCorrupt
		}
		// Rasterize before OCR. Never pass an arbitrary upload to the OCR file reader.
		img, _, e := image.Decode(bytes.NewReader(data))
		if e != nil {
			return result, ErrCorrupt
		}
		name := filepath.Join(dir, "photo.jpg")
		// #nosec G304 -- name is the fixed photo.jpg basename in our private temporary directory.
		file, e := os.OpenFile(name, os.O_CREATE|os.O_WRONLY, 0600)
		if e != nil {
			return result, e
		}
		e = jpeg.Encode(file, img, &jpeg.Options{Quality: 95})
		if closeErr := file.Close(); e != nil || closeErr != nil {
			return result, ErrCorrupt
		}
		result.Text = summaryOCR(ctx, name)
	default:
		if _, e := Sniff(data); e != nil {
			return result, ErrUnsupported
		}
		probe, e := ProbeFile(ctx, input)
		if e != nil || probe.Seconds <= 0 || !validSecond(probe.Seconds) {
			return result, ErrCorrupt
		}
		video := probe.Video()
		if video != nil && (video.Width <= 0 || video.Height <= 0 || video.Width > 4096 || video.Height > 4096) {
			return result, ErrCorrupt
		}
		var scope, parts []string
		result.Kind = "audio"
		if video != nil {
			result.Kind = "video"
			scope = append(scope, "Текст на трёх кадрах")
			for i, f := range []float64{.12, .50, .86} {
				at := probe.Seconds * f
				name := filepath.Join(dir, fmt.Sprintf("frame%d.jpg", i))
				args := append(baseArgs(), "-nostdin", "-threads", "1", "-ss", strconv.FormatFloat(at, 'f', 3, 64),
					"-f", probe.Format, "-i", "file:"+input, "-map", "0:V:0", "-frames:v", "1", "-vf", "scale=1280:960:force_original_aspect_ratio=decrease", "-map_metadata", "-1", "-f", "image2", "file:"+name)
				if _, e = run(ctx, 6*time.Second, "ffmpeg", args...); e == nil {
					if text := summaryOCR(ctx, name); text != "" {
						parts = append(parts, fmt.Sprintf("Кадр %.1f с\n%s", at, text))
					}
				}
			}
		}
		if probe.Audio() != nil {
			seconds := min(120, int(math.Ceil(probe.Seconds)))
			model := os.Getenv("SOCIAL_SUMMARY_WHISPER_MODEL")
			audio := filepath.Join(dir, "mono.wav")
			speech := ""
			if filepath.IsAbs(model) {
				args := append(baseArgs(), "-nostdin", "-threads", "1", "-f", probe.Format, "-i", "file:"+input,
					"-t", strconv.Itoa(seconds), "-map", "0:a:0", "-af", speechFilter, "-vn", "-sn", "-dn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", "-map_metadata", "-1", "-f", "wav", "file:"+audio)
				if _, e = run(ctx, 10*time.Second, "ffmpeg", args...); e == nil {
					speech = summaryCommand(ctx, "whisper-cli", "-m", model, "-f", audio, "-l", "auto", "-nt", "-np", "-ng", "-t", "2")
				}
			}
			if speech != "" {
				scope = append(scope, fmt.Sprintf("Речь с начала записи до %d с", seconds))
				parts = append([]string{"Речь\n" + speech}, parts...)
			} else {
				scope = append(scope, "Речь не распознана")
			}
		}
		result.Text = strings.Join(parts, "\n\n")
		result.Scope = strings.Join(scope, ". ")
	}
	if ctx.Err() != nil {
		return result, ctx.Err()
	}
	result.Text = strings.TrimSpace(strings.ReplaceAll(result.Text, "\x00", ""))
	if result.Text == "" {
		return result, ErrNoAssistantText
	}
	return result, nil
}
