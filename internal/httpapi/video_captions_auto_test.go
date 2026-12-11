package httpapi

import (
	"context"
	"errors"
	"io"
	"math"
	"mime"
	"mime/multipart"
	"os"
	"path/filepath"
	"socialnet/internal/av"
	"strings"
	"sync/atomic"
	"testing"
)

func TestSpeechVTT(t *testing.T) {
	got, e := speechVTT(speechResult{Segments: []speechSegment{{Start: 0.2, End: 2.8, Text: "Hello <script> & world"}, {Start: 3, End: 4.25, Text: " Second\nline "}}}, 5)
	if e != nil || !strings.Contains(got, "00:00:00.200 --> 00:00:02.800") || !strings.Contains(got, "&lt;script&gt; &amp;") || !strings.Contains(got, "Second line") {
		t.Fatal(got, e)
	}
	for _, segment := range []speechSegment{{-1, 2, "bad"}, {2, 1, "bad"}, {5.5, 6, "bad"}, {0, 99, "bad"}, {math.NaN(), 2, "bad"}, {0, math.Inf(1), "bad"}} {
		if _, e := speechVTT(speechResult{Segments: []speechSegment{segment}}, 5); e == nil {
			t.Fatal("accepted invalid timestamp", segment)
		}
	}
	if _, e := speechVTT(speechResult{Text: "No timestamps"}, 5); e == nil {
		t.Fatal("accepted unaligned transcript")
	}
	if got, e := speechVTT(speechResult{}, 5); e != nil || got != "" {
		t.Fatal(got, e)
	}
}

func TestAutomaticCaptionsQueueBudgetAndAuthor(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	owner := register(t, ts, "captionowner")
	other := register(t, ts, "captionother")
	if err := setTestRole(t, s, owner.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	settings := map[string]any{"mode": "direct", "provider": "openai", "base_url": "https://api.openai.com/v1", "api_key": "test-key", "auto_captions": true, "speech_model": "test-timestamps", "allow_users": true, "monthly_microusd": 500, "request_microusd": 100}
	owner.req("PUT", p("/admin/ai"), settings, 204)
	if owner.req("GET", p("/ai/status"), nil, 200)["auto_captions"] != true {
		t.Fatal("caption capability missing")
	}
	pool := s.store.Pool()
	ctx := t.Context()
	create := func() string {
		id := av.NewID()
		if _, err := pool.Exec(ctx, `INSERT INTO videos(id,owner_id,title,status,duration_sec,source_sha256,auto_captions) VALUES($1,$2,'Captions QA','ready',301,'\x00',true)`, id, owner.ID); err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO video_caption_jobs(video_id,state) VALUES($1,'queued')`, id); err != nil {
			t.Fatal(err)
		}
		path, err := s.avStore.Path("videos", id, "audio.mp3")
		if err != nil {
			t.Fatal(err)
		}
		if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(path, []byte("synthetic-audio-fixture"), 0600); err != nil {
			t.Fatal(err)
		}
		return id
	}
	var calls atomic.Int32
	fail := false
	request := func(_ context.Context, c aiSettings, path string, body io.Reader, contentType string, out any) error {
		calls.Add(1)
		if c.APIKey != "test-key" || path != "/audio/transcriptions" {
			t.Error("wrong provider configuration")
		}
		_, params, err := mime.ParseMediaType(contentType)
		if err != nil {
			return err
		}
		form, err := multipart.NewReader(body, params["boundary"]).ReadForm(1 << 20)
		if err != nil {
			return err
		}
		defer form.RemoveAll()
		if form.Value["model"][0] != "test-timestamps" || form.Value["response_format"][0] != "verbose_json" || form.Value["timestamp_granularities[]"][0] != "segment" || len(form.File["file"]) != 1 {
			t.Error("incomplete speech request")
		}
		if fail {
			return errors.New("synthetic provider failure")
		}
		*out.(*speechResult) = speechResult{Segments: []speechSegment{{0, 2, "Synthetic subtitle"}}}
		return nil
	}
	generate := func(ctx context.Context, c aiSettings, id string, uid int64, sec, attempt int) (string, error) {
		return s.makeVideoCaptionsWithRequest(ctx, c, id, uid, sec, attempt, request)
	}
	run := func() {
		t.Helper()
		if err := s.processVideoCaptionWith(ctx, generate); err != nil {
			t.Fatal(err)
		}
	}
	state := func(id string) string {
		t.Helper()
		var v string
		if err := pool.QueryRow(ctx, `SELECT state FROM video_caption_jobs WHERE video_id=$1`, id).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	first := create()
	run()
	run()
	if calls.Load() != 1 || state(first) != "ready" {
		t.Fatal("job repeated or not ready", calls.Load(), state(first))
	}
	result := owner.req("GET", p("/videos/%s/experience", first), nil, 200)
	if !strings.Contains(result["captions"].(string), "Synthetic subtitle") {
		t.Fatal(result)
	}
	if err := s.cleanupCaptionJobs(ctx); err != nil {
		t.Fatal(err)
	}
	path, _ := s.avStore.Path("videos", first, "audio.mp3")
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("temporary audio retained", err)
	}
	// Failure consumes a reservation once; only the owner can request another attempt.
	fail = true
	second := create()
	run()
	run()
	if calls.Load() != 2 || state(second) != "failed" {
		t.Fatal("failure was retried automatically")
	}
	other.req("POST", p("/videos/%s/captions/retry", second), map[string]any{}, 403)
	owner.req("POST", p("/videos/%s/captions/retry", second), map[string]any{}, 202)
	owner.req("POST", p("/videos/%s/captions/retry", second), map[string]any{}, 409)
	fail = false
	run() // 400 reserved; another 200 cannot fit the 500 budget.
	if calls.Load() != 2 || state(second) != "failed" {
		t.Fatal("budget did not stop the provider")
	}
	// Author edits while the provider is processing must win, including intentional empty subtitles.
	third := create()
	if err := s.processVideoCaptionWith(ctx, func(_ context.Context, _ aiSettings, id string, _ int64, _ int, _ int) (string, error) {
		owner.req("PUT", p("/videos/%s/captions", id), map[string]string{"content": ""}, 200)
		return "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nLate result\n", nil
	}); err != nil {
		t.Fatal(err)
	}
	if state(third) != "author" {
		t.Fatal("author overwritten")
	}
	if result := owner.req("GET", p("/videos/%s/experience", third), nil, 200); result["captions"] != "" {
		t.Fatal(result)
	}
	owner.req("POST", p("/videos/%s/captions/retry", third), map[string]any{}, 409)
	// An expired processing lease becomes a visible failure, never a silent paid retry.
	fourth := create()
	if _, err := pool.Exec(ctx, `UPDATE video_caption_jobs SET state='processing',attempts=3,available_at=now()-interval '1 minute' WHERE video_id=$1`, fourth); err != nil {
		t.Fatal(err)
	}
	if err := s.cleanupCaptionJobs(ctx); err != nil {
		t.Fatal(err)
	}
	if state(fourth) != "failed" {
		t.Fatal("expired lease stuck")
	}
	owner.req("POST", p("/videos/%s/captions/retry", fourth), map[string]any{}, 409)
}
