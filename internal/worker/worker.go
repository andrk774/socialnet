// Package worker: фоновая обработка задач из очереди (перекодирование видео).
//
// Воркер запускается отдельным процессом (`api worker`) и в Docker
// живёт в изолированной сети без доступа в интернет: если в ffmpeg найдётся
// уязвимость, злоумышленник окажется в контейнере, откуда некуда идти.
package worker

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"strings"
	"time"

	"socialnet/internal/av"
	"socialnet/internal/store"
)

const (
	MaxVideoSeconds = 30 * 60
)

type Worker struct {
	Store *store.Store
	AV    *av.Store
	Log   *slog.Logger
	// Events — мгновенное событие пользователю через шину API (Redis).
	// nil — пользователь узнает о готовности из уведомления и опроса статуса.
	Events func(ctx context.Context, userID int64, typ string, data any) error
}

// Run обрабатывает задачи, пока не отменят ctx.
func (w *Worker) Run(ctx context.Context) {
	w.Log.Info("worker started")
	lastStale := time.Time{}
	for ctx.Err() == nil {
		if time.Since(lastStale) > 5*time.Minute {
			w.cleanCallRecordings(ctx)
			if _, err := w.Store.Pool().Exec(ctx, `DELETE FROM call_rooms WHERE expires_at < now()`); err != nil {
				w.Log.Error("expire call rooms", "err", err)
			}
			w.cleanFailedSources(ctx)
			if n, err := w.Store.RequeueStale(ctx, time.Hour); err == nil && n > 0 {
				w.Log.Warn("requeued stale jobs", "count", n)
			}
			lastStale = time.Now()
		}
		did, err := w.ProcessOne(ctx)
		if err != nil {
			w.Log.Error("job", "err", err)
		}
		if !did {
			select {
			case <-ctx.Done():
			case <-time.After(2 * time.Second):
			}
		}
	}
}

// Metadata survives deletion of its room until the corresponding media is removed.
func (w *Worker) cleanCallRecordings(ctx context.Context) {
	rows, err := w.Store.Pool().Query(ctx, `SELECT id::text FROM call_recordings r WHERE expires_at<now() OR NOT EXISTS(SELECT 1 FROM call_rooms c WHERE c.id=r.room_id) LIMIT 100`)
	if err != nil {
		w.Log.Error("list expired call recordings", "err", err)
		return
	}
	var ids []string
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			break
		}
		ids = append(ids, id)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		w.Log.Error("read expired call recordings", "err", err)
		return
	}
	for _, id := range ids {
		if err = w.AV.Delete("recordings", id); err != nil {
			w.Log.Error("delete call recording", "err", err)
			continue
		}
		if _, err = w.Store.Pool().Exec(ctx, `DELETE FROM call_recordings WHERE id=$1`, id); err != nil {
			w.Log.Error("delete call recording metadata", "err", err)
		}
	}
}

// ProcessOne берёт одну задачу и выполняет её. false — очередь пуста.
func (w *Worker) ProcessOne(ctx context.Context) (bool, error) {
	job, err := w.Store.ClaimJob(ctx)
	if err != nil || job == nil {
		return false, err
	}
	switch job.Kind {
	case "video_transcode":
		err = w.transcodeVideo(ctx, job)
	case "video_mp4":
		err = w.backfillMP4(ctx, job)
	default:
		err = errors.New("unknown job kind " + job.Kind)
	}
	if err == nil {
		return true, w.Store.CompleteJob(ctx, job.ID)
	}
	w.Log.Warn("job failed", "id", job.ID, "kind", job.Kind, "attempt", job.Attempts, "err", err)
	final, ferr := w.Store.FailJob(ctx, job.ID, err.Error(), time.Duration(job.Attempts)*time.Minute)
	if ferr != nil {
		return true, ferr
	}
	if final && job.Kind == "video_transcode" {
		_ = w.Store.VideoFailed(ctx, job.Payload["video_id"], "processing failed")
		// Keep the source briefly so the owner can retry after an infrastructure failure.
	}
	return true, nil
}

func (w *Worker) cleanFailedSources(ctx context.Context) {
	rows, err := w.Store.Pool().Query(ctx, `SELECT id::text FROM videos WHERE status='failed' AND created_at<now()-interval '7 days'`)
	if err != nil {
		return
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			if src, e := w.AV.SourcePath(id); e == nil {
				_ = os.Remove(src)
			}
		}
	}
}

func (w *Worker) transcodeVideo(ctx context.Context, job *store.Job) error {
	id, format := job.Payload["video_id"], job.Payload["format"]
	if format != "mov" && format != "matroska" {
		return errors.New("bad format in job")
	}
	src, err := w.AV.SourcePath(id)
	if err != nil {
		return err
	}
	if _, err := os.Stat(src); errors.Is(err, os.ErrNotExist) {
		_ = w.Store.VideoFailed(ctx, id, "source missing")
		return nil // повторять бессмысленно
	}
	probe, err := av.ProbeFile(ctx, src)
	if err != nil || probe.Video() == nil {
		_ = w.Store.VideoFailed(ctx, id, "cannot read video")
		_ = os.Remove(src)
		return nil
	}
	dir, err := w.AV.Dir("videos", id)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return err
	}
	v := probe.Video()
	made, err := av.TranscodeHLS(ctx, src, probe.Format, dir, v.Height, MaxVideoSeconds, probe.Audio() != nil)
	if err != nil {
		_ = os.RemoveAll(dir)
		return err
	}
	poster, _ := w.AV.Path("videos", id, "poster.jpg")
	if err := av.Poster(ctx, src, probe.Format, poster, probe.Seconds); err != nil {
		_ = os.RemoveAll(dir)
		return err
	}
	// Remux each existing HLS rendition without re-encoding. Failed qualities
	// stay absent from the API and are retried through the persistent queue.
	mp4, mp4Renditions := "", []string{}
	for _, quality := range made {
		if err := av.RemuxMP4(ctx, dir, quality); err != nil {
			w.Log.Warn("remux mp4", "id", id, "quality", quality, "err", err)
			path, _ := w.AV.Path("videos", id, quality+".mp4")
			_ = os.Remove(path)
			continue
		}
		mp4, mp4Renditions = quality, append(mp4Renditions, quality)
	}
	var autoCaptions bool
	if err := w.Store.Pool().QueryRow(ctx, `SELECT auto_captions FROM videos WHERE id=$1`, id).Scan(&autoCaptions); err != nil {
		return err
	}
	captionState := "no_speech"
	if autoCaptions && probe.Audio() != nil {
		audio, _ := w.AV.Path("videos", id, "audio.mp3")
		if err := av.ExtractCaptionAudio(ctx, src, probe.Format, audio); err != nil {
			captionState = "failed"
			_ = os.Remove(audio)
			w.Log.Warn("caption audio extraction failed", "id", id)
		} else {
			captionState = "queued"
		}
	}
	if err := w.AV.Commit(ctx, "videos", id); err != nil { // в S3, если настроено
		return err
	}
	secs := int(math.Min(math.Round(probe.Seconds), MaxVideoSeconds))
	owner, err := w.Store.VideoReady(ctx, id, secs, v.Width, v.Height, made, mp4, mp4Renditions...)
	if errors.Is(err, store.ErrNotFound) {
		_ = w.AV.Delete("videos", id) // видео удалили, пока шла обработка
	} else if err != nil {
		return err
	} else {
		if autoCaptions {
			if _, err := w.Store.Pool().Exec(ctx, `INSERT INTO video_caption_jobs(video_id,state) VALUES($1,$2) ON CONFLICT DO NOTHING`, id, captionState); err != nil {
				return err
			}
		}
		if _, err := w.Store.EnqueueVideoMP4Backfill(ctx, id); err != nil {
			w.Log.Warn("queue missing mp4 renditions", "id", id, "err", err)
		}
		_, _ = w.Store.CreateNotification(ctx, store.NewNotification{UserID: owner, Type: "video_ready"})
		if w.Events != nil {
			if err := w.Events(ctx, owner, "video_ready", map[string]any{"id": id, "qualities": made}); err != nil {
				w.Log.Warn("publish video_ready", "err", err)
			}
		}
	}
	_ = os.Remove(src)
	w.Log.Info("video ready", "id", id, "qualities", made)
	return nil
}

// backfillMP4 собирает MP4 для видео, обработанного до появления MP4:
// скачивает плейлист и сегменты (с диска или из S3) и склеивает их.
func (w *Worker) backfillMP4(ctx context.Context, job *store.Job) error {
	id, rendition := job.Payload["video_id"], job.Payload["rendition"]
	v, err := w.Store.Video(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if v.Status != "ready" {
		return nil
	}
	if _, exists := v.MP4Sources[rendition]; exists {
		return nil
	}
	tmpRoot, err := w.AV.TempDir()
	if err != nil {
		return err
	}
	tmp, err := os.MkdirTemp(tmpRoot, "mp4-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(tmp) }()
	playlist := rendition + ".m3u8"
	if err := w.AV.Fetch(ctx, "videos", id, playlist, filepath.Join(tmp, playlist)); err != nil {
		return err
	}
	data, err := os.ReadFile(filepath.Join(tmp, playlist)) //nolint:gosec // наш временный файл
	if err != nil {
		return err
	}
	for _, line := range strings.Split(string(data), "\n") {
		name := strings.TrimSpace(line)
		if name == "" || strings.HasPrefix(name, "#") {
			continue
		}
		// в плейлисте только наши имена сегментов; всё прочее — повод остановиться
		if _, err := w.AV.Key("videos", id, name); err != nil || !strings.HasSuffix(name, ".ts") {
			return errors.New("unexpected entry in playlist: " + name)
		}
		if err := w.AV.Fetch(ctx, "videos", id, name, filepath.Join(tmp, name)); err != nil {
			return err
		}
	}
	if err := av.RemuxMP4(ctx, tmp, rendition); err != nil {
		return err
	}
	if err := w.AV.PutFile(ctx, "videos", id, rendition+".mp4", tmp); err != nil {
		return err
	}
	return w.Store.SetVideoMP4(ctx, id, rendition)
}
