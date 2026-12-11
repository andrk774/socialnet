package httpapi

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"html"
	"io"
	"math"
	"mime/multipart"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
)

type speechSegment struct {
	Start float64 `json:"start"`
	End   float64 `json:"end"`
	Text  string  `json:"text"`
}
type speechResult struct {
	Text     string          `json:"text"`
	Segments []speechSegment `json:"segments"`
}

func speechVTT(result speechResult, seconds int) (string, error) {
	if seconds <= 0 || seconds > 1800 {
		return "", errors.New("invalid video duration")
	}
	if len(result.Segments) == 0 {
		if strings.TrimSpace(result.Text) != "" {
			return "", errors.New("provider omitted timestamps")
		}
		return "", nil
	}
	if len(result.Segments) > 4000 {
		return "", errors.New("too many caption segments")
	}
	stamp := func(sec float64) string {
		ms := int64(math.Round(sec * 1000))
		return fmt.Sprintf("%02d:%02d:%02d.%03d", ms/3600000, ms/60000%60, ms/1000%60, ms%1000)
	}
	var out strings.Builder
	out.WriteString("WEBVTT\n\n")
	previous := float64(0)
	for _, s := range result.Segments {
		if math.IsNaN(s.Start) || math.IsInf(s.Start, 0) || math.IsNaN(s.End) || math.IsInf(s.End, 0) || s.Start < 0 || s.Start >= float64(seconds) || s.End <= s.Start || s.Start < previous || s.End > float64(seconds)+2 {
			return "", errors.New("invalid caption timestamps")
		}
		previous = s.Start
		text := strings.Join(strings.Fields(s.Text), " ")
		text = strings.Map(func(r rune) rune {
			if unicode.IsControl(r) {
				return -1
			}
			return r
		}, text)
		if text == "" {
			continue
		}
		out.WriteString(stamp(s.Start) + " --> " + stamp(math.Min(s.End, float64(seconds))) + "\n" + html.EscapeString(text) + "\n\n")
		if out.Len() > 200000 {
			return "", errors.New("captions too large")
		}
	}
	if out.Len() == 8 {
		return "", nil
	}
	return out.String(), nil
}

func (s *Server) RunVideoCaptionWorker(ctx context.Context) {
	timer := time.NewTicker(10 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			if err := s.cleanupCaptionJobs(ctx); err != nil {
				s.log.Warn("caption job maintenance unavailable")
			}
			if err := s.processVideoCaption(ctx); err != nil {
				s.log.Warn("automatic captions unavailable")
			}
		}
	}
}

func (s *Server) processVideoCaption(ctx context.Context) error {
	return s.processVideoCaptionWith(ctx, s.makeVideoCaptions)
}

func (s *Server) processVideoCaptionWith(ctx context.Context, generate func(context.Context, aiSettings, string, int64, int, int) (string, error)) error {
	c, err := s.loadAI(ctx)
	if err != nil {
		return err
	}
	if !captionProviderReady(c) {
		return nil
	}
	// Lease exceeds the provider timeout. Competing API replicas cannot claim the same video.
	var id string
	var owner int64
	var seconds, attempt int
	err = s.store.Pool().QueryRow(ctx, `WITH picked AS (
 SELECT j.video_id FROM video_caption_jobs j JOIN videos v ON v.id=j.video_id JOIN users u ON u.id=v.owner_id
 WHERE j.state='queued' AND j.available_at<=now() AND j.attempts<3 AND j.audio_removed_at IS NULL AND v.status='ready' AND u.deleted_at IS NULL AND u.banned_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM video_captions c WHERE c.video_id=j.video_id)
 AND ($1 OR EXISTS(SELECT 1 FROM staff_access a WHERE a.user_id=u.id AND 'system.manage'=ANY(a.permissions)))
 ORDER BY j.available_at FOR UPDATE OF j SKIP LOCKED LIMIT 1)
 UPDATE video_caption_jobs j SET state='processing',attempts=attempts+1,available_at=now()+interval '10 minutes',updated_at=now()
 FROM picked p,videos v WHERE j.video_id=p.video_id AND v.id=j.video_id RETURNING j.video_id::text,v.owner_id,v.duration_sec,j.attempts`, c.AllowUsers).Scan(&id, &owner, &seconds, &attempt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	state, code := "ready", ""
	content, err := generate(ctx, c, id, owner, seconds, attempt)
	if err != nil {
		state = "failed"
		code = "provider_or_budget"
	} else if content == "" {
		state = "no_speech"
	}
	tx, e := s.store.Pool().Begin(ctx)
	if e != nil {
		return e
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var current string
	if e = tx.QueryRow(ctx, `SELECT state FROM video_caption_jobs WHERE video_id=$1 AND attempts=$2 FOR UPDATE`, id, attempt).Scan(&current); errors.Is(e, pgx.ErrNoRows) {
		return nil
	} else if e != nil {
		return e
	}
	if current != "processing" {
		return nil
	}
	if state == "ready" {
		tag, e := tx.Exec(ctx, `INSERT INTO video_captions(video_id,content,source) SELECT id,$2,'automatic' FROM videos WHERE id=$1 AND status='ready' ON CONFLICT(video_id) DO NOTHING`, id, content)
		if e != nil {
			return e
		}
		if tag.RowsAffected() == 0 {
			state = "author"
		}
	}
	// Persist failures, including ambiguous provider timeouts; retry is explicit and bounded.
	if _, e = tx.Exec(ctx, `UPDATE video_caption_jobs SET state=$2,last_error=$3,updated_at=now() WHERE video_id=$1 AND attempts=$4 AND state='processing'`, id, state, code, attempt); e != nil {
		return e
	}
	return tx.Commit(ctx)
}

func captionProviderReady(c aiSettings) bool {
	return c.Enabled && c.AutoCaptions && c.KeySet && c.SpeechModel != "" && c.Mode == "direct" && (c.Provider == "openai" || c.Provider == "compatible")
}

// No automatic retry after an ambiguous timeout: the owner can explicitly retry up to three times.
func (s *Server) cleanupCaptionJobs(ctx context.Context) error {
	pool := s.store.Pool()
	if _, err := pool.Exec(ctx, `UPDATE video_caption_jobs SET state='failed',last_error='interrupted',updated_at=now() WHERE state='processing' AND available_at<now()`); err != nil {
		return err
	}
	if _, err := pool.Exec(ctx, `UPDATE video_caption_jobs j SET state='author',updated_at=now() WHERE state IN ('queued','failed') AND EXISTS(SELECT 1 FROM video_captions c WHERE c.video_id=j.video_id)`); err != nil {
		return err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id string
	err = tx.QueryRow(ctx, `SELECT video_id::text FROM video_caption_jobs WHERE audio_removed_at IS NULL AND (state IN ('ready','no_speech','author') OR (state IN ('queued','failed') AND updated_at<now()-interval '7 days')) ORDER BY updated_at FOR UPDATE SKIP LOCKED LIMIT 1`).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	removeCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	if err = s.avStore.RemoveCaptionAudio(removeCtx, id); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `UPDATE video_caption_jobs SET audio_removed_at=now(),state=CASE WHEN state='queued' THEN 'failed' ELSE state END,last_error=CASE WHEN state='queued' THEN 'expired' ELSE last_error END WHERE video_id=$1`, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Server) makeVideoCaptions(ctx context.Context, c aiSettings, id string, owner int64, seconds, attempt int) (string, error) {
	return s.makeVideoCaptionsWithRequest(ctx, c, id, owner, seconds, attempt, aiRequestBody)
}

func (s *Server) makeVideoCaptionsWithRequest(ctx context.Context, c aiSettings, id string, owner int64, seconds, attempt int, request func(context.Context, aiSettings, string, io.Reader, string, any) error) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	dir, err := os.MkdirTemp("", "mango-captions-")
	if err != nil {
		return "", err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	audio := filepath.Join(dir, "audio.mp3")
	if err = s.avStore.Fetch(ctx, "videos", id, "audio.mp3", audio); err != nil {
		return "", err
	}
	info, err := os.Stat(audio)
	if err != nil {
		return "", err
	}
	if info.Size() == 0 || info.Size() > 24*1024*1024 {
		return "", errors.New("invalid caption audio size")
	}
	data, err := os.ReadFile(audio) // #nosec G304 -- fixed audio.mp3 inside an os.MkdirTemp directory, populated only by the UUID-validated AV store.
	if err != nil {
		return "", err
	}
	if len(data) == 0 || len(data) > 24*1024*1024 {
		return "", errors.New("invalid caption audio size")
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	if err = form.WriteField("model", c.SpeechModel); err != nil {
		return "", err
	}
	if err = form.WriteField("response_format", "verbose_json"); err != nil {
		return "", err
	}
	if err = form.WriteField("timestamp_granularities[]", "segment"); err != nil {
		return "", err
	}
	file, err := form.CreateFormFile("file", "audio.mp3")
	if err != nil {
		return "", err
	}
	if _, err = file.Write(data); err != nil {
		return "", err
	}
	if err = form.Close(); err != nil {
		return "", err
	}
	c.RequestID = fmt.Sprintf("video-captions:%s:%d", id, attempt)
	if err = s.reserveAIUnits(ctx, c, owner, c.RequestID, max(1, (seconds+299)/300)); err != nil {
		return "", err
	}
	var result speechResult
	if err = request(ctx, c, "/audio/transcriptions", &body, form.FormDataContentType(), &result); err != nil {
		return "", err
	}
	return speechVTT(result, seconds)
}
