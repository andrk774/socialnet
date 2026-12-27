package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"socialnet/internal/antivirus"
	"strconv"
	"strings"
	"syscall"
	"time"

	"socialnet/internal/av"
	"socialnet/internal/backup"
	"socialnet/internal/config"
	"socialnet/internal/db"
	"socialnet/internal/errorreport"
	"socialnet/internal/httpapi"
	"socialnet/internal/realtime"
	"socialnet/internal/redisx"
	"socialnet/internal/s3"
	"socialnet/internal/searchindex"
	"socialnet/internal/store"
	"socialnet/internal/webpush"
	"socialnet/internal/worker"

	_ "time/tzdata" // часовые пояса для тихого режима: в минимальном образе их нет
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(log); err != nil {
		log.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	// Проверка живости для Docker HEALTHCHECK без curl/wget в образе:
	// `api probe http://127.0.0.1:8080/health`
	if len(os.Args) == 3 && os.Args[1] == "probe" {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, os.Args[2], nil) // #nosec G704 -- команда probe для healthcheck: адрес задаёт docker-compose
		if err != nil {
			return err
		}
		resp, err := http.DefaultClient.Do(req) // #nosec G704 -- см. выше
		if err != nil {
			return err
		}
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return fmt.Errorf("probe: %d", resp.StatusCode)
		}
		_, _ = os.Stdout.Write(body)
		return nil
	}

	// Ключи для Web Push: `api gen-vapid`, вывод положить в .env
	if len(os.Args) == 2 && os.Args[1] == "gen-vapid" {
		pub, priv, err := webpush.GenerateVAPID()
		if err != nil {
			return err
		}
		fmt.Printf("VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\n", pub, priv)
		return nil
	}

	cfg, err := config.Load()
	if err != nil {
		return err
	}
	antivirus.Configure(cfg.MediaDir, cfg.Identity.Mode == "ecosystem" || cfg.Identity.Mango.Enabled)
	reporter := errorreport.NewFromEnv("socialnet")
	defer reporter.Close()
	log = slog.New(errorreport.Handler{Next: log.Handler(), Reporter: reporter, SkipServer: true})

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.Connect(ctx, cfg.DatabaseURL, 30*time.Second)
	if err != nil {
		return err
	}
	defer pool.Close()

	supportOnly := len(os.Args) == 2 && os.Args[1] == "support-api"
	if supportOnly && cfg.AutoMigrate {
		return errors.New("support-api requires DB_AUTO_MIGRATE=false")
	}
	migrationCommand := len(os.Args) == 2 && os.Args[1] == "migrate"
	if cfg.AutoMigrate || migrationCommand {
		if err := db.Migrate(ctx, pool); err != nil {
			return err
		}
		log.Info("migrations applied")
	} else if err := db.CheckSchema(ctx, pool); err != nil {
		return err
	}
	if migrationCommand {
		return nil
	}
	if len(os.Args) == 2 && os.Args[1] == "search-reindex" {
		return store.New(pool).QueueSearchReindex(ctx)
	}
	if len(os.Args) == 2 && os.Args[1] == "search-indexer" {
		client, err := searchindex.New(cfg.MeiliURL, cfg.MeiliAPIKey)
		if err != nil {
			return err
		}
		st := store.New(pool)
		ready := false
		for ctx.Err() == nil {
			if !ready {
				initCtx, cancel := context.WithTimeout(ctx, time.Minute)
				_, err = client.Ensure(initCtx)
				if err == nil {
					err = st.QueueSearchReindex(initCtx)
				}
				cancel()
				ready = err == nil
			}
			n := 0
			if ready {
				n, err = st.IndexSearchBatch(ctx, client)
			}
			if err != nil {
				log.Warn("search indexing deferred", "err", err)
				ready = false
			}
			if n > 0 {
				log.Info("search documents synchronized", "count", n)
				continue
			}
			select {
			case <-ctx.Done():
				return nil
			case <-time.After(2 * time.Second):
			}
		}
		return nil
	}

	// Назначить первого администратора:
	//   docker compose exec api /api make-admin user@example.com
	if len(os.Args) == 3 && os.Args[1] == "make-admin" {
		if err := store.New(pool).GrantStaffByOperator(ctx, os.Args[2], store.StaffTemplate("admin"), "Operator make-admin bootstrap", true); err != nil {
			return err
		}
		log.Info("user is now admin", "email", os.Args[2])
		return nil
	}
	// Explicit private permissions are never part of make-admin.
	// api grant-staff user@example.com private.messages.read,private.photos.read "Reason for this grant"
	if len(os.Args) > 1 && os.Args[1] == "grant-staff" {
		if len(os.Args) != 5 {
			return errors.New("usage: api grant-staff email permission1,permission2 reason")
		}
		return store.New(pool).GrantStaffByOperator(ctx, os.Args[2], strings.Split(os.Args[3], ","), os.Args[4], false)
	}

	// Резервные копии: `api backup` — один раз, `api backup-loop` — каждый день
	// в BACKUP_HOUR (UTC), `api restore <файл> --yes` — восстановить (затирает данные!).
	if len(os.Args) >= 2 && (os.Args[1] == "backup" || os.Args[1] == "backup-loop") {
		return runBackups(ctx, cfg, store.New(pool), log, os.Args[1] == "backup-loop")
	}
	if len(os.Args) >= 3 && os.Args[1] == "restore" {
		if len(os.Args) < 4 || os.Args[3] != "--yes" {
			return errors.New("restore replaces all data in DATABASE_URL; add --yes to confirm")
		}
		if err := backup.Restore(ctx, os.Args[2], cfg.DatabaseURL, cfg.BackupKey); err != nil {
			return err
		}
		log.Info("restored", "file", os.Args[2])
		return nil
	}

	// Собрать MP4 для видео, обработанных до его появления: `api backfill-mp4`.
	// Задачи выполнит воркер.
	if len(os.Args) == 2 && os.Args[1] == "restore-media" {
		c := offsiteS3(cfg)
		if c == nil {
			return errors.New("restore-media needs BACKUP_S3_ENDPOINT and the other BACKUP_S3_* settings")
		}
		n, err := backup.MediaSync{Dir: cfg.MediaDir, S3: c, Prefix: "media/", Key: cfg.BackupKey, Log: log}.Restore(ctx)
		if err != nil {
			return err
		}
		log.Info("media restored", "files", n)
		return nil
	}
	if len(os.Args) == 2 && os.Args[1] == "backfill-mp4" {
		n, err := store.New(pool).EnqueueMP4Backfill(ctx)
		if err != nil {
			return err
		}
		log.Info("mp4 jobs queued", "count", n)
		return nil
	}

	// Фоновый обработчик видео: `api worker` (отдельный контейнер).
	if len(os.Args) == 2 && os.Args[1] == "worker" {
		avStore, err := av.NewStore(filepath.Join(cfg.MediaDir, "av"))
		if err != nil {
			return err
		}
		avStore.Remote = httpapi.NewS3(cfg)
		wk := &worker.Worker{Store: store.New(pool), AV: avStore, Log: log}
		if cfg.RedisURL != "" {
			opt, err := redisx.ParseURL(cfg.RedisURL)
			if err != nil {
				return err
			}
			rc := redisx.New(opt)
			defer rc.Close()
			wk.Events = func(ctx context.Context, user int64, typ string, data any) error {
				msg, err := realtime.Encode("worker", user, typ, data)
				if err != nil {
					return err
				}
				_, err = rc.Do(ctx, "PUBLISH", realtime.BusChannel, msg)
				return err
			}
		}
		wk.Run(ctx)
		return nil
	}

	// A mixed-version installation retains a single instance of each worker.
	if supportOnly {
		api, err := httpapi.New(cfg, store.New(pool), log)
		if err != nil {
			return err
		}
		api.UseSupportMode()
		return serveSupport(ctx, api.Router())
	}

	if s3c := httpapi.NewS3(cfg); s3c != nil {
		if err := s3c.EnsureBucket(ctx); err != nil {
			log.Warn("s3 bucket check", "err", err)
		}
	}
	st := store.New(pool)
	if raw := os.Getenv("SOCIALNET_RANK_PERCENT"); raw != "" && raw != "0" {
		pct, err := strconv.Atoi(raw)
		if err != nil {
			return fmt.Errorf("SOCIALNET_RANK_PERCENT: %w", err)
		}
		conn, err := st.EnableRankPilot(os.Getenv("SOCIALNET_RANK_SOCKET"), pct)
		if err != nil {
			return fmt.Errorf("rank pilot: %w", err)
		}
		defer func() { _ = conn.Close() }()
		log.Info("rank pilot enabled", "percent", pct)
	}
	api, err := httpapi.New(cfg, st, log)
	if err != nil {
		return err
	}
	go api.RunVideoCaptionWorker(ctx)
	go api.RunMusicRecognitionWorker(ctx)
	go func() {
		tick := time.NewTicker(time.Hour)
		defer tick.Stop()
		for {
			if err := api.RecordAudienceWeek(ctx); err != nil && ctx.Err() == nil {
				log.Warn("weekly audience report", "err", err)
			}
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			}
		}
	}()
	go api.RunFormsWorker(ctx)
	go api.RunWorkflowScheduler(ctx)
	go api.RunAdminNotificationsWorker(ctx)
	srv := &http.Server{
		Addr:    cfg.HTTPAddr,
		Handler: api.Router(),
		// Защита от slowloris: на заголовки 5 секунд. Таймауты чтения тела
		// и записи заданы для каждого маршрута отдельно (см. httpapi.deadlines).
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    64 << 10,
	}

	// Раз в 15 минут — письма тем, кто пропустил уведомления.
	go func() {
		t := time.NewTicker(15 * time.Minute)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				if n, err := api.RunDigest(ctx); err != nil {
					log.Error("digest", "err", err)
				} else if n > 0 {
					log.Info("digest emails sent", "count", n)
				}
			}
		}
	}()

	// Шина событий (Redis), доставка Callback API, детектор аномалий.
	api.Start(ctx)

	// /metrics — на отдельном адресе, который не публикуется наружу.
	if cfg.MetricsAddr != "off" {
		msrv := &http.Server{Addr: cfg.MetricsAddr, Handler: api.MetricsHandler(), ReadHeaderTimeout: 5 * time.Second}
		go func() {
			if err := msrv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
				log.Error("metrics server", "err", err)
			}
		}()
		defer msrv.Close() //nolint:errcheck
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", cfg.HTTPAddr)
		if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}

	log.Info("shutting down")
	shCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shCtx)
}

// offsiteS3 — внешнее хранилище копий (BACKUP_S3_*), nil — не задано.
func offsiteS3(cfg config.Config) *s3.Client {
	if cfg.OffsiteEndpoint == "" {
		return nil
	}
	return &s3.Client{Endpoint: cfg.OffsiteEndpoint, Region: cfg.OffsiteRegion, Bucket: cfg.OffsiteBucket,
		AccessKey: cfg.OffsiteAccessKey, SecretKey: cfg.OffsiteSecretKey, PathStyle: cfg.OffsitePathStyle,
		HTTP: &http.Client{Timeout: 10 * time.Minute}}
}

func runBackups(ctx context.Context, cfg config.Config, st *store.Store, log *slog.Logger, loop bool) error {
	o := backup.Options{DatabaseURL: cfg.DatabaseURL, Dir: cfg.BackupDir, Key: cfg.BackupKey, Keep: cfg.BackupKeep,
		S3Prefix: "backups/", Log: log}
	if cfg.BackupS3 {
		o.S3 = httpapi.NewS3(cfg)
	}
	offsite := offsiteS3(cfg)
	if offsite != nil {
		o.S3 = offsite // внешнее хранилище важнее: копия переживёт сервер
	}
	if o.Key == nil {
		log.Warn("BACKUP_ENC_KEY is not set: backups are stored unencrypted")
	}
	if err := os.MkdirAll(os.TempDir(), 0o700); err != nil {
		return err
	}
	once := func() error {
		res, err := backup.Run(ctx, o)
		if res != nil {
			if rerr := st.RecordBackup(ctx, res.Name, res.Size, res.SHA256, res.Encrypted, res.RestoreOK,
				res.RestoreErr, res.Duration); rerr != nil {
				log.Error("record backup", "err", rerr)
			}
		} else if err != nil {
			_ = st.RecordBackup(ctx, "", 0, "", o.Key != nil, false, err.Error(), 0)
		}
		if err != nil {
			log.Error("backup failed", "err", err)
			return err
		}
		log.Info("backup ok", "name", res.Name, "size", res.Size, "tables", res.Tables, "duration", res.Duration.String())
		// медиафайлы на локальном диске — их копия тоже уходит наружу
		if offsite != nil && cfg.BackupMedia && cfg.S3Endpoint == "" {
			m := backup.MediaSync{Dir: cfg.MediaDir, S3: offsite, Prefix: "media/", Key: cfg.BackupKey, Log: log}
			mr, err := m.Run(ctx)
			if err != nil {
				log.Error("media backup failed", "err", err)
				return err
			}
			log.Info("media backup ok", "uploaded", mr.Uploaded, "deleted", mr.Deleted, "skipped", mr.Skipped, "total", mr.Total)
		}
		return nil
	}
	if !loop {
		return once()
	}
	for {
		now := time.Now().UTC()
		next := time.Date(now.Year(), now.Month(), now.Day(), cfg.BackupHour, 0, 0, 0, time.UTC)
		if !next.After(now) {
			next = next.Add(24 * time.Hour)
		}
		log.Info("next backup", "at", next)
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(time.Until(next)):
		}
		_ = once() // ошибка уже в логе и в метрике; следующая попытка — завтра
	}
}
