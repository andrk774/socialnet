// Package httpapi: HTTP-слой (маршруты, middleware, обработчики).
package httpapi

import (
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"socialnet/internal/auth"
	"socialnet/internal/av"
	"socialnet/internal/config"
	"socialnet/internal/fcm"
	"socialnet/internal/linksafety"
	"socialnet/internal/lyrics"
	"socialnet/internal/mailer"
	"socialnet/internal/media"
	"socialnet/internal/rag"
	"socialnet/internal/realtime"
	"socialnet/internal/redisx"
	"socialnet/internal/safehttp"
	"socialnet/internal/searchindex"
	"socialnet/internal/store"
	"socialnet/internal/webpush"
	"socialnet/internal/yookassa"
)

// UseSupportMode prevents handing restricted videos to an older scheduling worker.
func (s *Server) UseSupportMode() { s.supportOnly = true }

type Server struct {
	supportOnly    bool
	translationDir string
	photoHashes    photoHashCache
	ragIndex       rag.Index
	links          *linksafety.Checker
	cfg            config.Config
	store          *store.Store
	tokens         *auth.TokenIssuer
	lyrics         *lyrics.Client
	hub            *realtime.Hub
	log            *slog.Logger

	msgLimiter    limiter // лимит сообщений на пользователя (антиспам)
	uploadLimiter limiter
	wsTickets     ticketStore
	files         media.Storage

	mailer      mailer.Mailer
	box         *auth.SecretBox // шифрование секретов 2FA
	mfaLimiter  limiter         // попытки кодов 2FA и пароля на пользователя
	mailLimiter limiter         // повторная отправка писем
	vulnLimiter limiter         // сообщения об уязвимостях с одного IP

	vapid      *webpush.VAPID // nil — push выключен
	fcm        *fcm.Client
	fcmLimiter limiter
	pushClient *http.Client
	pushHosts  []string // разрешённые push-сервисы (защита от SSRF)

	walletLimiter limiter // денежные операции на пользователя

	avStore *av.Store     // музыка и видео
	avSem   chan struct{} // не больше N одновременных ffmpeg в API

	root           *chi.Mux     // для поиска шаблона маршрута (права токенов API)
	appLimiter     limiter      // запросы на токен приложения
	botLimiter     limiter      // запросы на токен бота
	callbackClient *http.Client // Callback API: не ходит во внутреннюю сеть
	tiles          *tileProxy   // nil — карта выключена
	tileLimiter    limiter
	weather        *weatherCache // nil — прогноз выключен
	weatherLimiter limiter
	publicLimiter  limiter
	showcase       showcaseCache    // витрина главной для гостей
	yookassa       *yookassa.Client // nil — покупка монет выключена
	m              *serverMetrics
	static         map[string]staticFile // встроенный фронтенд
	sw             []byte                // сервис-воркер со списком файлов оболочки
	redis          *redisx.Client        // nil — один экземпляр, всё в памяти
	instance       string                // id экземпляра для шины событий

	// callbackInsecure — только для тестов: разрешает http:// и локальный сервер.
	callbackInsecure bool
}

func New(cfg config.Config, st *store.Store, log *slog.Logger) (*Server, error) {
	if cfg.MeiliURL != "" {
		client, err := searchindex.New(cfg.MeiliURL, cfg.MeiliAPIKey)
		if err != nil {
			return nil, err
		}
		st.SetSearchEngine(client)
	}
	if err := cfg.AndroidRuntime.Validate(); err != nil {
		return nil, err
	}
	if err := cfg.Identity.Validate(); err != nil {
		return nil, err
	}
	var files media.Storage
	files, err := media.NewDisk(cfg.MediaDir)
	if err != nil {
		return nil, err
	}
	avStore, err := av.NewStore(filepath.Join(cfg.MediaDir, "av"))
	if err != nil {
		return nil, err
	}
	if s3c := NewS3(cfg); s3c != nil {
		files = &media.S3{C: s3c}
		avStore.Remote = s3c
	}
	box, err := auth.NewSecretBox(cfg.TOTPKey)
	if err != nil {
		return nil, err
	}
	var vapid *webpush.VAPID
	fcmClient, err := fcm.New(cfg.FCMCredentialsFile)
	if err != nil {
		return nil, err
	}
	if cfg.VAPIDPublic != "" {
		if vapid, err = webpush.NewVAPID(cfg.VAPIDPublic, cfg.VAPIDPrivate, "mailto:"+cfg.SecurityContact); err != nil {
			return nil, err
		}
	}
	var m mailer.Mailer = &mailer.Log{Log: log}
	if cfg.SMTPHost != "" {
		m = &mailer.SMTP{Addr: cfg.SMTPHost + ":" + cfg.SMTPPort, User: cfg.SMTPUser,
			Password: cfg.SMTPPassword, From: cfg.MailFrom}
	}
	var rc *redisx.Client
	if cfg.RedisURL != "" {
		opt, err := redisx.ParseURL(cfg.RedisURL)
		if err != nil {
			return nil, err
		}
		rc = redisx.New(opt)
	}
	lim := func(name string, rps float64, burst int) limiter {
		if !cfg.RateLimitsEnabled {
			return unrestrictedLimiter{}
		}
		if rc != nil {
			return newRedisLimiter(rc, log, name, rps, burst)
		}
		return newIPRateLimiter(rps, burst)
	}
	var tickets ticketStore = newWSTickets()
	if rc != nil {
		tickets = &redisTickets{r: rc, local: newWSTickets(), log: log}
	}
	var yk *yookassa.Client
	if cfg.YooKassaShopID != "" {
		yk = yookassa.New(cfg.YooKassaAPIURL, cfg.YooKassaShopID, cfg.YooKassaSecretKey)
	}
	srv := &Server{
		links:    linksafety.New(),
		yookassa: yk,
		redis:    rc,
		instance: newInstanceID(),
		cfg:      cfg,
		store:    st,
		tokens:   auth.NewTokenIssuer(cfg.JWTSecret, cfg.AccessTTL),
		hub:      realtime.NewHub(),
		log:      log,

		msgLimiter:    lim("msg", 1, 30),          // 60 в минуту, всплеск 30
		uploadLimiter: lim("upload", 30.0/60, 20), // 30 фото в минуту
		wsTickets:     tickets,
		files:         files,

		mailer:         m,
		box:            box,
		mfaLimiter:     lim("mfa", 5.0/300, 5),   // 5 попыток за 5 минут
		mailLimiter:    lim("mail", 3.0/3600, 3), // 3 письма в час
		vulnLimiter:    lim("vuln", 5.0/3600, 5), // 5 отчётов в час с IP
		tileLimiter:    lim("tile", 20, 400),     // карта грузит десятки тайлов разом
		weatherLimiter: lim("weather", 1, 30),    // прогноз: 60 в минуту
		publicLimiter:  lim("public", 5, 60),     // открытый каталог и карта сайта, с IP

		vapid:      vapid,
		fcm:        fcmClient,
		fcmLimiter: newIPRateLimiter(1.0/60, 2),
		pushClient: webpush.SafeClient(),
		pushHosts:  webpush.DefaultHosts,

		walletLimiter: lim("wallet", 20.0/60, 20), // 20 операций в минуту

		avStore: avStore,
		avSem:   make(chan struct{}, 2),

		appLimiter:     lim("app", 5, 20),  // несколько запросов в секунду
		botLimiter:     lim("bot", 20, 40), // ботам — больше
		callbackClient: safehttp.Client(10 * time.Second),
	}
	if cfg.WeatherURL != "" {
		srv.weather = newWeatherCache()
	}
	if cfg.LyricsEnabled {
		srv.lyrics = lyrics.New()
	}
	if cfg.TileURL != "" {
		srv.tiles = newTileProxy(filepath.Join(cfg.MediaDir, "tile-cache"))
	}
	if cfg.CookieSecure && (cfg.LegalOperator == "" || cfg.LegalINN == "" || cfg.LegalAddress == "") {
		log.Warn("legal documents show placeholders: set LEGAL_OPERATOR, LEGAL_INN, LEGAL_ADDRESS and LEGAL_EMAIL before launch")
	}
	srv.initMetrics()
	srv.static = loadStatic()
	srv.translationDir = verifiedTranslationDir(os.Getenv("SOCIAL_TRANSLATION_DIR"))
	srv.sw = buildServiceWorker(srv.static)
	return srv, nil
}

func (s *Server) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(s.identityPolicy)

	r.Use(middleware.RequestID)
	if s.cfg.TrustProxy {
		// IP клиента из X-Forwarded-For — только за своим Nginx, и только тот
		// адрес, который дописал наш прокси (справа налево, пропуская свои
		// подсети). True-Client-IP, X-Real-IP и левые записи XFF присылает сам
		// клиент — им не верим, иначе подменой IP обходится лимит на перебор.
		// (middleware.RealIP верил им — GHSA-3fxj-6jh8-hvhx, GHSA-rjr7-jggh-pgcp.)
		if len(s.cfg.TrustedProxies) > 0 {
			r.Use(middleware.ClientIPFromXFF(s.cfg.TrustedProxies...))
		} else {
			// Legacy single-hop mode requires the origin to be reachable only
			// through the proxy. Prefer explicit TRUSTED_PROXIES CIDRs.
			r.Use(middleware.ClientIPFromXFFTrustedProxies(1))
		}
	}
	r.Use(s.instrument)
	r.Use(s.recoverExceptions)
	r.Use(securityHeaders)

	s.root = r

	r.Get("/.well-known/security.txt", s.handleSecurityTxt)
	r.Get("/legal/{doc}", s.handleLegalPage)
	r.Get("/mini-app-content/{id}", s.handleHostedContent)
	r.Get("/mini-app-files/{id}/{ticket}/*", s.handleHostedContent)
	r.Get("/mini-app-preview/{token}", s.handleAppPreviewPage)
	r.Get("/mini-app-preview/{token}/content", s.handleAppPreviewPage)
	r.Get("/mini-app-preview/{token}/files/*", s.handleAppPreviewPage)
	r.Get("/trails", s.handleTrails)
	r.Get("/trails/{id}", s.handleTrail)
	r.Get("/qr/e/{id}", s.handleQRScan)
	r.Get("/tv", func(w http.ResponseWriter, r *http.Request) { s.serveStatic(w, r, "/static/tv.html") })
	r.Get("/robots.txt", s.handleRobots)
	r.Get("/sitemap.xml", s.handleSitemap)
	r.Get("/api/v1/openapi.json", s.handleOpenAPI)
	if !s.cfg.DocsDisabled {
		r.Handle("/docs/*", docsHandler())
		r.Get("/docs", http.RedirectHandler("/docs/", http.StatusMovedPermanently).ServeHTTP)
	}
	r.Get("/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	perMin, burst := s.cfg.AuthRatePerMin, s.cfg.AuthRateBurst
	if perMin <= 0 {
		perMin = 10
	}
	if burst <= 0 {
		burst = 20
	}
	authLimiter := limitMiddleware(s.limiter("auth", float64(perMin)/60, burst))

	// Обычные JSON-запросы: таймаут и лимит тела 1 MiB.
	r.Group(func(r chi.Router) {
		r.Use(deadlines(20 * time.Second))
		r.Use(middleware.Timeout(15 * time.Second))
		r.Use(limitJSONBody)

		r.Route("/api/v1", func(r chi.Router) {
			r.With(limitMiddleware(s.limiter("vk-leads", 4, 30))).Post("/integrations/vk/callback", s.vkCallback)
			r.With(limitMiddleware(newIPRateLimiter(0.15, 8))).Post("/tv/open", s.tvOpen)
			r.With(limitMiddleware(s.limiter("tv-pulse", 12, 35))).Post("/tv/pulse", s.tvPulse)
			r.With(limitMiddleware(s.limiter("tv-lyrics", 1, 10))).Post("/tv/lyrics", s.tvLyrics)
			r.With(limitMiddleware(s.limiter("workflow-hooks", .5, 10))).Post("/workflow-hooks/{id}", s.workflowHook)
			r.With(limitMiddleware(s.limiter("error-ingest", 2, 30))).Post("/error-ingest", s.errorCollect)
			r.With(limitMiddleware(s.limiter("linkcheck", 0.5, 10))).Post("/links/check", s.handleLinkCheck)
			r.Get("/app-directory/hosting-limits", s.handleHostingLimits)
			r.With(limitMiddleware(s.publicLimiter)).Get("/mail/unsubscribe/{key}", s.handleDigestUnsubscribe)
			r.With(limitMiddleware(s.publicLimiter)).Post("/mail/unsubscribe/{key}", s.handleDigestUnsubscribe)
			r.With(limitMiddleware(s.publicLimiter)).Get("/localization/{locale}", s.localization(false))
			r.Route("/auth", func(r chi.Router) {
				r.Use(authLimiter)
				r.Get("/providers", s.handleIdentityOptions)
				r.Get("/oidc/{provider}/{action}", s.handleOIDC)
				r.Post("/oidc/{provider}/backchannel", s.handleOIDCBackchannel)
				r.With(s.requireAuth).Post("/oidc/logout", s.handleOIDCLogout)
				r.With(s.requireAuth).Post("/oidc/{provider}/link", s.handleOIDCLink)
				r.Post("/register", s.handleRegister)
				r.Post("/login", s.handleLogin)
				r.Post("/mobile/exchange", s.handleMobileExchange)
				r.Post("/refresh", s.handleRefresh)
				r.Post("/logout", s.handleLogout)
				r.Post("/2fa/verify", s.handleMFAVerify)
				r.Post("/email/verify", s.handleVerifyEmail)
				r.Post("/password/forgot", s.handleForgotPassword)
				r.Post("/password/reset", s.handleResetPassword)
				r.Post("/qr/start", s.handleQRLoginStart)
			})
			// опрос входа по QR: раз в 2 секунды до 2 минут — свой лимит, мягче входа по паролю
			r.With(limitMiddleware(s.limiter("qrpoll", 2, 20))).Post("/auth/qr/poll", s.handleQRLoginPoll)

			// OAuth 2.0: обмен кода на токен и отзыв (RFC 7009) — без входа, по client_id.
			r.Route("/oauth", func(r chi.Router) {
				r.Use(authLimiter)
				r.Post("/token", s.handleOAuthToken)
				r.Post("/revoke", s.handleOAuthRevoke)
			})

			r.Group(func(r chi.Router) {
				r.Use(s.requireAuth)
				r.Use(s.communityAudit)
				r.Use(s.moduleEnabled)
				r.With(limitMiddleware(newIPRateLimiter(0.1, 6))).Post("/tv/link", s.tvLink)
				r.With(limitMiddleware(s.limiter("tv-control", 12, 35))).Post("/tv/control", s.tvControl)
				s.discoveryRoutes(r)
				s.formRoutes(r)
				s.bookingRoutes(r)
				s.workflowRoutes(r)
				s.errorTrackerRoutes(r)
				s.arcadeRoutes(r)
				s.chatWorkspaceRoutes(r)

				// профиль и приватность
				r.Post("/spaces", s.handleSpaces)
				r.Get("/users/me", s.handleMe)
				r.Get("/users/me/preview", s.handleAudiencePreview)
				r.Get("/users/me/learn", s.handleLearn)
				r.Put("/users/me/learn", s.handleLearn)
				r.Get("/users/me/animations", s.handleActionAnimations)
				r.Patch("/users/me/animations", s.handleActionAnimations)
				r.Put("/communities/{id}/appearance", s.handleCommunityAppearance)
				r.Get("/music/preferences", s.handleMusicPreferences)
				r.Put("/music/preferences/{id}", s.handleMusicPreference)
				r.Get("/music/artist/subscription", s.handleArtistSubscription)
				r.Put("/music/artist/subscription", s.handleArtistSubscription)
				r.Delete("/music/artist/subscription", s.handleArtistSubscription)
				r.Get("/account-labels", s.handleAccountLabels)
				r.Get("/users/me/verification", s.handleMyVerification)
				r.Put("/users/me/verification", s.handleMyVerification)
				r.Get("/users/me/security-methods", s.handleSecurityMethods)
				r.Get("/users/me/profile-sections", s.handleProfileSections)
				r.Put("/users/me/profile-sections/{section}", s.handleProfileSections)
				r.Get("/users/{id}/profile-sections", s.handleProfileSections)
				r.Post("/product-events", s.handleProductEvent)
				r.Post("/users/me/screen-minute", s.screenMinute)
				r.Get("/users/me/audience-consent", s.audienceChoice)
				r.Put("/users/me/audience-consent", s.audienceChoice)
				r.Get("/users/{id}/showcase", s.handleProfileShowcase)
				r.Put("/users/me/showcase", s.handleSaveShowcase)
				r.Get("/users/me/profile-qr.svg", s.handleProfileQR)
				r.Get("/users/me/memories", s.handleMemories)
				r.Get("/users/me/login-history", s.handleLoginHistory)
				// вход по QR-коду на другом устройстве (только из сеанса, не токеном приложения)
				r.Get("/qr-login/{id}", s.handleQRLoginInfo)
				r.Post("/qr-login/{id}/approve", s.handleQRLoginDecide(true))
				r.Post("/qr-login/{id}/reject", s.handleQRLoginDecide(false))
				r.Patch("/users/me", s.handleUpdateMe)
				r.Delete("/users/me", s.handleDeleteAccount)
				r.Get("/users/me/consents", s.handleConsents)
				r.Post("/users/me/consents", s.handleAcceptConsents)
				r.Patch("/users/me/privacy", s.handleUpdatePrivacy)
				r.Get("/users/me/public-posts", s.handlePublicPosts)
				r.Patch("/users/me/public-posts", s.handlePublicPosts)
				r.Get("/users/me/family", s.handleFamily)
				r.Post("/users/me/family", s.handleFamily)
				r.Post("/users/me/android-health", s.handleAndroidHealth)
				r.Get("/users/by-username/{username}", s.handleGetUserByUsername)
				r.Get("/users/{id}", s.handleGetUser)

				// друзья и блокировки
				r.Post("/users/{id}/friend", s.handleFriendAdd)
				r.Delete("/users/{id}/friend", s.handleFriendRemove)
				r.Post("/users/{id}/friend/reject", s.handleFriendReject)
				r.Get("/users/{id}/friends", s.handleFriendsList)
				r.Get("/connections/events", s.handleConnectionEvents)
				r.Get("/friends/requests", s.handleFriendRequests)
				r.Post("/users/{id}/block", s.handleBlock)
				r.Delete("/users/{id}/block", s.handleUnblock)
				r.Get("/blocks", s.handleBlockedList)

				// посты, лента, хэштеги
				r.Post("/posts", s.handleCreatePost)
				r.Get("/posts/{id}", s.handleGetPost)
				r.Patch("/posts/{id}", s.handleUpdatePost)
				r.Delete("/posts/{id}", s.handleDeletePost)
				r.Put("/posts/{id}/share", s.handlePostShare)
				r.Post("/posts/{id}/like", s.handleLike)
				r.Delete("/posts/{id}/like", s.handleUnlike)
				r.Get("/posts/{id}/comments", s.handleComments)
				r.Post("/posts/{id}/comments", s.handleAddComment)
				r.Delete("/comments/{id}", s.handleDeleteComment)
				r.Get("/comments/{id}/replies", s.handleReplies)
				r.Get("/comments/{id}/reactions", s.handleCommentReactors)
				r.Post("/comments/{id}/reactions", s.handleCommentReact)
				r.Delete("/comments/{id}/reactions", s.handleCommentReact)
				r.Get("/posts/{id}/reactions", s.handlePostReactors)
				r.Post("/posts/{id}/reactions", s.handleReact)
				r.Delete("/posts/{id}/reactions", s.handleUnlike)
				r.Get("/users/{id}/posts", s.handleWall)
				r.Get("/users/{id}/reviews", s.handleUserReviews)
				r.Get("/feed", s.handleFeed)
				r.Put("/posts/{id}/recommendation-hide", s.handleRecommendationFeedback)
				r.Delete("/posts/{id}/recommendation-hide", s.handleRecommendationFeedback)
				r.Get("/feed/news", s.handleNews)
				r.Get("/feed/news/preferences", s.handleNewsPreferences)
				r.Put("/feed/news/preferences", s.handleNewsPreferences)
				r.Get("/clips", s.handleClips)
				r.Get("/feed/discover", s.handleFeedDiscovery)
				r.Get("/feed/ideas", s.handleIdeas)
				r.Get("/feed/ideas/saved", s.handleIdeasSaved)
				r.Put("/feed/ideas/saved/{id}", s.handleIdeasSaved)
				r.Delete("/feed/ideas/saved/{id}", s.handleIdeasSaved)
				r.Get("/feed/preferences", s.handleFeedPreferences)
				r.Put("/feed/preferences", s.handleFeedPreferences)
				r.Post("/feed/recommendations/reset", s.handleResetFeedRecommendations)
				r.Get("/post-drafts/{scope}", s.handlePostDraft)
				r.Put("/post-drafts/{scope}", s.handlePostDraft)
				r.Get("/hashtags/{tag}/posts", s.handleHashtag)
				r.Get("/posts/{id}/audience", s.handlePostAudience)
				r.Post("/posts/{id}/poll/votes", s.handleVote)
				r.Delete("/posts/{id}/poll/votes", s.handleRetractVote)
				r.Get("/posts/{id}/poll/options/{oid}/voters", s.handlePollVoters)
				r.Get("/scheduled-posts", s.handleScheduledList)
				r.Patch("/scheduled-posts/{sid}", s.handleReschedule)
				r.Delete("/scheduled-posts/{sid}", s.handleCancelScheduled)

				// закладки
				r.Get("/bookmarks", s.handleBookmarks)
				r.Get("/collections", s.handleCollections)
				r.Post("/resumable-videos", s.handleResumable)
				r.Get("/resumable-videos/{upload}", s.handleResumable)
				r.Delete("/resumable-videos/{upload}", s.handleResumable)
				r.Put("/resumable-videos/{upload}/chunks/{part}", s.handleResumable)
				r.Get("/author-studio", s.handleAuthorStudio)
				r.Post("/posts/{id}/view", s.handlePostView)
				r.Get("/live", s.handleLive)
				r.Post("/live", s.handleLive)
				r.Get("/live/{lid}", s.handleLive)
				r.Get("/live/{lid}/preview", s.handleLive)
				r.Post("/live/{lid}/action", s.handleLive)
				r.Post("/live/{lid}/media", s.handleLiveMedia)
				r.Delete("/live/{lid}/media", s.handleLiveMedia)
				r.Get("/live/{lid}/recordings", s.handleLiveRecordings)
				r.Get("/videos/{vid}/experience", s.handleVideoExperience)
				r.Put("/videos/{vid}/progress", s.handleVideoExperience)
				r.Put("/videos/{vid}/captions", s.handleVideoExperience)
				r.Post("/videos/{vid}/captions/retry", s.handleVideoExperience)
				r.Put("/videos/{vid}/audience", s.handleVideoExperience)
				r.Post("/videos/{vid}/retry", s.handleRetryVideo)
				r.Get("/video-history", s.handleVideoHistory)
				r.Delete("/video-history", s.handleVideoHistory)
				r.Get("/conversations/{id}/topics", s.handleChatTopics)
				r.Post("/conversations/{id}/topics", s.handleChatTopics)
				r.Patch("/conversations/{id}/topics/{topic}", s.handleChatTopics)
				r.Get("/conversations/{id}/topics/{topic}/messages", s.handleChatTopics)
				r.Get("/conversations/{id}/scheduled-messages", s.handleScheduledMessages)
				r.Post("/conversations/{id}/scheduled-messages", s.handleScheduledMessages)
				r.Delete("/conversations/{id}/scheduled-messages/{scheduled}", s.handleScheduledMessages)
				r.Get("/communities/{cid}/channels", s.handleCommunityTopics)
				r.Post("/communities/{cid}/channels", s.handleCommunityTopics)
				r.Put("/communities/{cid}/channels/{channel}", s.handleCommunityTopics)
				r.Delete("/communities/{cid}/channels/{channel}", s.handleCommunityTopics)
				r.Get("/communities/{cid}/topics", s.handleCommunityTopics)
				r.Post("/communities/{cid}/topics", s.handleCommunityTopics)
				r.Put("/communities/{cid}/topics/{tid}", s.handleCommunityTopics)
				r.Get("/communities/{cid}/topics/{tid}/replies", s.handleCommunityTopics)
				r.Post("/communities/{cid}/topics/{tid}/replies", s.handleCommunityTopics)
				r.Put("/users/{id}/posts/pin", s.handleWallPin(false))
				r.Put("/communities/{id}/posts/pin", s.handleWallPin(true))
				r.Delete("/users/{id}/posts/pin", s.handleWallPin(false))
				r.Delete("/communities/{id}/posts/pin", s.handleWallPin(true))
				r.Get("/shared-albums", s.sharedAlbums)
				r.Get("/shared-albums/{aid}", s.sharedAlbum)
				r.Post("/shared-albums/{aid}/plans", s.sharedAlbum)
				r.Put("/shared-albums/{aid}/members/{uid}", s.sharedAlbum)
				r.Put("/shared-albums/{aid}/photos/{photo}", s.sharedAlbum)
				r.Delete("/shared-albums/{aid}/members/{uid}", s.sharedAlbum)
				r.Delete("/shared-albums/{aid}/photos/{photo}", s.sharedAlbum)
				r.Get("/events/due", s.dueEvents)
				r.Get("/events/{id}/reminder", s.eventReminder)
				r.Put("/events/{id}/reminder", s.eventReminder)
				r.Get("/route-teams", s.myTeams)
				r.Get("/routes/{rid}/team", s.routeTeam)
				r.Post("/routes/{rid}/team", s.routeTeam)
				r.Put("/routes/{rid}/team/members/{uid}", s.routeTeam)
				r.Delete("/routes/{rid}/team/members/{uid}", s.routeTeam)
				r.Put("/routes/{rid}/team/entries/{entry}", s.routeTeam)
				r.Post("/communities/{cid}/answers", s.communityAnswers)
				r.Get("/communities/{cid}/sections/{section}", s.handleCommunitySection)
				r.Post("/communities/{cid}/sections/{section}", s.handleCommunitySection)
				r.Put("/communities/{cid}/sections/{section}/permissions", s.handleCommunitySection)
				r.Put("/communities/{cid}/sections/{section}/{page}", s.handleCommunitySection)
				r.Delete("/communities/{cid}/sections/{section}/{page}", s.handleCommunitySection)
				r.Get("/communities/{cid}/sections/{section}/{page}/history", s.handleCommunitySection)
				r.Post("/collections", s.handleCollections)
				r.Get("/collections/{cid}", s.handleCollections)
				r.Patch("/collections/{cid}", s.handleCollections)
				r.Delete("/collections/{cid}", s.handleCollections)
				r.Post("/collections/{cid}/items", s.handleCollections)
				r.Delete("/collections/{cid}/items/{item}", s.handleCollections)
				r.Put("/bookmarks/{kind}/{target}", s.handleAddBookmark)
				r.Delete("/bookmarks/{kind}/{target}", s.handleRemoveBookmark)

				// документы
				r.Get("/tickets", s.tickets(false))
				r.Post("/tickets", s.tickets(false))
				r.Get("/tickets/{ticket}", s.tickets(false))
				r.Post("/tickets/{ticket}", s.tickets(false))
				r.Patch("/tickets/{ticket}", s.tickets(false))
				r.Get("/documents", s.handleMyDocuments)
				r.Patch("/documents/{did}", s.handleRenameDocument)
				r.Delete("/documents/{did}", s.handleDeleteDocument)
				r.Get("/documents/{did}/download", s.handleDownloadDocument)

				// маршруты (GPX)
				r.Get("/routes", s.handleMyRoutes)
				r.Get("/routes/catalog", s.handleRouteCatalog)
				r.Get("/routes/{rid}", s.handleGetRoute)
				r.Patch("/routes/{rid}", s.handleRenameRoute)
				r.Delete("/routes/{rid}", s.handleDeleteRoute)
				r.Get("/routes/{rid}/gpx", s.handleRouteGPX)
				r.Post("/routes/{rid}/marks", s.handleAddMark)
				r.Post("/routes/{rid}/marks/{pid}/check", s.handleCheckMark)
				r.Delete("/routes/{rid}/marks/{pid}", s.handleDeleteMark)
				r.Get("/routes/{rid}/reviews", s.handleRouteReviews)
				r.Get("/notices", s.handleNotices)
				r.Post("/routes/{rid}/reviews", s.handleReviewRoute)
				r.Delete("/routes/{rid}/reviews", s.handleDeleteRouteReview)

				// уведомления
				r.Get("/notifications", s.handleNotifications)
				r.Delete("/notifications", s.handleNotificationsClear)
				r.Post("/notifications/read", s.handleNotificationsRead)

				// сообщения и реалтайм
				r.Post("/users/{id}/messages", s.handleSendMessage)
				r.Get("/conversations", s.handleConversations)
				r.Get("/messages/important", s.handleImportantMessages)
				r.Get("/messages/search", s.handleMessageSearch)
				r.Get("/conversations/{id}/messages", s.handleMessages)
				r.Get("/conversations/{id}/reactions", s.handleMessageReactions)
				r.Put("/conversations/{id}/messages/{mid}/reaction", s.handleSetMessageReaction)
				r.Delete("/conversations/{id}/messages/{mid}/reaction", s.handleSetMessageReaction)
				r.Get("/conversations/{id}/important", s.handleMessageStars)
				r.Put("/conversations/{id}/messages/{mid}/important", s.handleSetMessageStar)
				r.Delete("/conversations/{id}/messages/{mid}/important", s.handleSetMessageStar)
				r.Get("/conversations/{id}/trash", s.handleMessageTrash)
				r.Post("/conversations/{id}/messages/{mid}/restore", s.handleEditMessage)
				r.Get("/conversations/{id}/translation", s.handleChatTranslationSettings)
				r.Put("/conversations/{id}/translation", s.handleChatTranslationSettings)
				r.Put("/conversations/{id}/messages/{mid}", s.handleEditMessage)
				r.Delete("/conversations/{id}/messages/{mid}", s.handleEditMessage)
				r.Post("/conversations/{id}/read", s.handleMarkRead)
				r.Get("/conversations/{id}/pin", s.handleGetPin)
				r.Put("/conversations/{id}/pin", s.handleSetPin)
				r.Get("/ads/settings", s.adSettings)
				r.Get("/ads/campaigns", s.adList(false))
				r.Post("/ads/campaigns", s.adSave)
				r.Put("/ads/campaigns/{id}", s.adSave)
				r.Post("/ads/campaigns/{id}/action", s.adAction(false))
				r.Post("/ads/serve", s.adServe)
				r.Post("/ads/events", s.adEvent)
				r.Get("/ai/status", s.handleAIStatus)
				r.Get("/stickers", s.handleStickers)
				r.Post("/stickers", s.handleCreateSticker)
				r.Post("/stickers/remove", s.handleDeleteSticker)
				r.Post("/conversations/{id}/typing", s.handleTyping)
				r.Post("/conversations/{id}/messages", s.handleSendToConversation)
				r.Post("/chats", s.handleCreateChat)
				r.Patch("/conversations/{id}", s.handleRenameChat)
				r.Get("/conversations/{id}/members", s.handleChatMembers)
				r.Post("/conversations/{id}/members", s.handleAddChatMember)
				r.Delete("/conversations/{id}/members/{uid}", s.handleRemoveChatMember)
				r.Put("/conversations/{id}/members/{uid}/role", s.handleSetChatRole)
				r.Get("/voice/{vid}", s.handleServeVoice)
				r.Get("/video-messages/{vid}", s.handleServeVideoMessage)
				r.Put("/users/me/keys", s.handleSetKey)
				r.Get("/users/{id}/keys", s.handleGetKey)
				r.Post("/ws/ticket", s.handleWSTicket)

				// фото
				r.Put("/users/me/avatar", s.handleSetAvatar)
				r.Delete("/media/{id}", s.handleDeleteMedia)
				r.Get("/studio", s.handleStudio)
				r.With(limitMiddleware(s.limiter("creator-studio", 3, 25))).Post("/studio", s.handleStudioAction)
				r.Get("/users/me/statistics", s.handlePersonalStats)
				r.Get("/users/me/statistics/audience", s.creatorAudience)
				r.Get("/call-rooms", s.handleCallRooms)
				r.Post("/call-rooms", s.handleCallRooms)
				r.Get("/call-rooms/{rid}", s.handleCallRooms)
				r.Post("/call-rooms/{rid}/action", s.handleCallRooms)
				r.Get("/call-rooms/{rid}/recordings", s.handleCallRecordings)
				r.Get("/call-rooms/{rid}/recordings/{recording}", s.handleCallRecordings)
				r.Get("/calls/config", s.handleCallConfig)
				r.Get("/calls", s.handleCalls)
				r.Delete("/calls/history", s.handleClearCallHistory)
				r.Get("/calls/{id}", s.handleCall)
				r.Post("/calls/{id}/action", s.handleCallAction)
				r.Post("/users/{id}/calls", s.handleCreateCall)
				r.Get("/users/me/comments", s.handleOwnComments)
				r.Get("/photos", s.handleLibraryPhotos)
				r.Patch("/photos", s.handleOrganizePhotos)
				r.Patch("/photos/{id}", s.handleDescribePhoto)
				r.Get("/photos/{id}/comments", s.handlePhotoComments)
				r.Post("/photos/{id}/comments", s.handlePhotoComments)
				r.Get("/photo-albums", s.handlePhotoAlbums)
				r.Post("/photo-albums", s.handleCreatePhotoAlbum)

				// безопасность аккаунта
				r.Post("/users/me/email/verification", s.handleResendVerification)
				r.Post("/users/me/password", s.handleChangePassword)
				r.Post("/users/me/2fa/setup", s.handle2FASetup)
				r.Post("/users/me/2fa/enable", s.handle2FAEnable)
				r.Post("/users/me/2fa/disable", s.handle2FADisable)
				r.Post("/users/me/2fa/backup-codes", s.handleBackupCodes)
				r.Get("/sessions", s.handleSessions)
				r.Delete("/sessions/{sid}", s.handleRevokeSession)
				r.Post("/sessions/revoke-others", s.handleRevokeOtherSessions)
				r.Get("/security/events", s.handleSecurityEvents)

				// онлайн-статус и уведомления
				r.Post("/presence", s.handlePresence)
				r.Get("/friends/categories", s.handleFriendCategories)
				r.Get("/friends/suggestions", s.handleFriendSuggestions)
				r.Put("/friends/{id}/categories", s.handleFriendCategories)
				r.Get("/users/me/notification-settings", s.handleGetNotificationSettings)
				r.Put("/users/me/notification-settings", s.handlePutNotificationSettings)
				r.Get("/push/vapid-public-key", s.handleVAPIDKey)
				r.Post("/push/subscriptions", s.handlePushSubscribe)
				r.Post("/push/fcm/devices", s.handleFCMRegister)
				r.Post("/push/fcm/remove", s.handleFCMRemove)
				r.Post("/push/fcm/test", s.handleFCMTest)
				r.Delete("/push/subscriptions", s.handlePushUnsubscribe)

				// кошелёк и подарки
				r.Get("/wallet", s.handleWallet)
				r.Post("/wallet/history/clear", s.handleClearWalletHistory)
				r.Post("/wallet/transfer", s.handleTransfer)
				r.Post("/wallet/daily-bonus", s.handleDailyBonus)
				r.Get("/wallet/packages", s.handleCoinPackages)
				r.Get("/coin-promotion", s.handleCoinPromotion)
				r.Post("/coin-promotion/preview", s.handleCoinPromotion)
				r.Get("/creator-products", s.handleCreatorProducts)
				r.Post("/creator-products", s.handlePublishCreatorProduct)
				r.Post("/creator-products/{id}/buy", s.handleBuyCreatorProduct)
				r.Post("/creator-products/{id}/notes", s.handleAppendCreatorProduct)
				r.Delete("/creator-products/{id}", s.handleArchiveCreatorProduct)
				r.Get("/wallet/purchases", s.handleMyPurchases)
				r.Post("/wallet/purchases", s.handleCreatePurchase)
				r.Get("/wallet/purchases/{pid}", s.handleGetPurchase)
				r.Get("/gifts/catalog", s.handleGiftCatalog)
				r.Post("/users/{id}/gifts", s.handleSendGift)
				r.Get("/users/{id}/gifts", s.handleUserGifts)
				r.Post("/communities/{id}/donate", s.handleDonate)
				r.Get("/communities/{id}/wallet", s.handleCommunityWallet)
				r.Post("/communities/{id}/wallet/payout", s.handleCommunityPayout)

				// музыка
				r.Get("/artist/me", s.handleArtistCabinet)
				r.Put("/artist/me", s.handleArtistCabinet)
				r.Get("/tracks/{tid}", s.handleGetTrack)
				r.Get("/tracks/{tid}/release", s.handleTrackRelease)
				r.Put("/tracks/{tid}/release", s.handleTrackRelease)
				r.Get("/tracks/{tid}/concert", s.handleTrackConcert)
				r.Put("/tracks/{tid}/concert", s.handleTrackConcert)
				r.Delete("/tracks/{tid}/concert", s.handleTrackConcert)
				r.Get("/tracks/{tid}/lyrics", s.handleTrackLyrics)
				r.Put("/tracks/{tid}/lyrics", s.handleTrackLyrics)
				r.Post("/tracks/{tid}/listen", s.handleTrackListen)
				r.Delete("/tracks/{tid}", s.handleDeleteTrack)
				r.Post("/tracks/{tid}/my-music", s.handleAddMyMusic)
				r.Delete("/tracks/{tid}/my-music", s.handleRemoveMyMusic)
				r.Get("/users/{id}/music", s.handleUserMusic)
				r.Get("/music/year", s.musicYear)
				r.Post("/music/recognize", s.handleMusicRecognition)
				r.Get("/music/stats", s.musicStats)
				r.Get("/music/listen", s.handleListen)
				r.Put("/music/listen", s.handleSaveListen)
				r.Delete("/music/listen", s.handleClearListen)
				r.Get("/music/listen/{id}", s.handleFriendListen)
				r.Get("/music/listen/{id}/votes", s.handleListenVotes)
				r.Put("/music/listen/{id}/votes", s.handleListenVotes)
				r.Get("/music/concerts", s.handleMusicConcerts)
				r.Get("/music/catalog", s.handleMusicCatalog)
				r.Get("/music/artist", s.handleMusicArtist)
				r.With(limitMiddleware(s.limiter("music-list-preview", 1, 10))).Post("/music/imports/preview", s.handlePreviewList)
				r.With(limitMiddleware(s.limiter("music-list-apply", 1, 8))).Post("/music/imports/apply", s.handleApplyList)
				r.Get("/music/imports/favorites", s.handleMusicFavorites)
				r.Post("/music/imports/favorites/remove", s.handleMusicFavorites)
				r.Get("/music/imports/capabilities", s.handleMusicImportCapabilities)
				r.Get("/music/imports/tracks/{key}", s.handleImportedTrack)
				r.Post("/music/imports/playlists", s.handleSyncImportedPlaylist)
				r.Post("/music/imports/inspect", s.handleInspectMusicImport)
				r.Post("/music/imports/restore", s.handleRestoreMusicImport)
				r.Get("/music/imports/duplicates", s.handleDuplicateMusic)
				r.Post("/music/imports/duplicates/merge", s.handleMergeDuplicateMusic)
				r.Get("/users/{id}/playlists", s.handleUserPlaylists)
				r.Post("/playlists", s.handleCreatePlaylist)
				r.Get("/playlists/{id}", s.handleGetPlaylist)
				r.Patch("/playlists/{id}", s.handleRenamePlaylist)
				r.Delete("/playlists/{id}", s.handleDeletePlaylist)
				r.Post("/playlists/{id}/tracks", s.handleAddPlaylistTrack)
				r.Patch("/playlists/{id}/order", s.handleReorderPlaylist)
				r.Delete("/playlists/{id}/tracks/{tid}", s.handleRemovePlaylistTrack)

				// видео
				r.Post("/videos/{vid}/view", s.handleVideoView)
				r.Get("/users/{id}/cover", s.handleGetCover)
				r.Put("/users/me/cover", s.handlePutCover)
				r.Get("/videos/{vid}", s.handleGetVideo)
				r.Patch("/videos/{vid}", s.handleUpdateVideo)
				r.Delete("/videos/{vid}", s.handleDeleteVideo)
				r.Get("/users/{id}/videos", s.handleUserVideos)

				// сообщества
				r.Post("/communities", s.handleCreateCommunity)
				r.Get("/communities", s.handleMyCommunities)
				r.Get("/communities/popular", s.handlePopularCommunities)
				r.Get("/communities/by-slug/{slug}", s.handleGetCommunityBySlug)
				r.Get("/communities/{id}", s.handleGetCommunity)
				r.Patch("/communities/{id}", s.handleUpdateCommunity)
				r.Post("/communities/{id}/join", s.handleJoinCommunity)
				r.Post("/communities/{id}/leave", s.handleLeaveCommunity)
				r.Get("/community-invitations", s.handleMyCommunityInvitations)
				r.Post("/communities/{id}/invitation", s.handleAcceptCommunityInvitation)
				r.Get("/communities/{id}/management", s.handleCommunityManagement)
				r.Put("/communities/{id}/management", s.handleCommunityManagement)
				r.Get("/communities/{id}/invitations", s.handleCommunityPeople)
				r.Post("/communities/{id}/invitations", s.handleCommunityPeople)
				r.Get("/communities/{id}/bans", s.handleCommunityPeople)
				r.Post("/communities/{id}/bans", s.handleCommunityPeople)
				r.Get("/communities/{id}/audit", s.handleCommunityAudit)
				r.Get("/communities/{id}/longpoll", s.handleCommunityLongPoll)
				r.Get("/communities/{id}/members", s.handleCommunityMembers)
				r.Put("/communities/{id}/members/{userID}/role", s.handleSetMemberRole)
				r.Delete("/communities/{id}/members/{userID}", s.handleRemoveMember)
				r.Get("/communities/{id}/posts", s.handleCommunityWall)
				r.Get("/communities/{id}/requests", s.handleJoinRequests)
				r.Post("/communities/{id}/requests/{userID}/approve", s.handleResolveJoin(true))
				r.Post("/communities/{id}/requests/{userID}/reject", s.handleResolveJoin(false))
				r.Get("/communities/{id}/events", s.handleCommunityEvents)
				r.Get("/communities/{id}/emoji", s.handleCommunityEmoji)
				r.Get("/communities/{id}/fundraisers", s.handleCommunityFundraisers)
				r.Post("/communities/{id}/fundraisers", s.handleCreateFundraiser)
				r.Get("/fundraisers", s.handleFundraisers)
				r.Get("/fundraisers/{id}", s.handleGetFundraiser)
				r.Post("/fundraisers/{id}/donate", s.handleDonateFundraiser)
				r.Post("/fundraisers/{id}/close", s.handleCloseFundraiser)
				r.Post("/communities/{id}/emoji", s.handleAddEmoji)
				r.Delete("/communities/{id}/emoji/{eid}", s.handleDeleteEmoji)

				// истории
				r.Get("/stories/preferences", s.handleStoryPreferences)
				r.Put("/stories/preferences", s.handleStoryPreferences)
				r.Post("/stories", s.handleCreateStory)
				r.Get("/stories/feed", s.handleStoriesFeed)
				r.Get("/users/{id}/stories", s.handleUserStories)
				r.Post("/stories/{id}/view", s.handleViewStory)
				r.Put("/stories/{id}/vote", s.handleStoryVote)
				r.Get("/stories/{id}/viewers", s.handleStoryViewers)
				r.Delete("/stories/{id}", s.handleDeleteStory)

				// мероприятия
				r.Post("/events", s.handleCreateEvent)
				r.Get("/events", s.handleUpcomingEvents)
				r.Get("/events/{id}", s.handleGetEvent)
				r.Patch("/events/{id}", s.handleUpdateEvent)
				r.Delete("/events/{id}", s.handleDeleteEvent)
				r.Post("/events/{id}/rsvp", s.handleRSVP)
				r.Delete("/events/{id}/rsvp", s.handleCancelRSVP)
				r.Get("/events/{id}/attendees", s.handleAttendees)
				r.Delete("/events/{id}/attendees/{uid}", s.handleRemoveAttendee)
				r.Get("/events/{id}/applications", s.handleApplications)
				r.Post("/events/{id}/applications/{uid}", s.handleDecideApplication)
				r.Get("/hikes", s.handleHikes)
				r.Get("/weather", s.handleWeather)
				r.Get("/plus", s.handlePlus)
				r.Post("/plus/buy", s.handleBuyPlus)
				r.Patch("/plus", s.handlePlusSettings)
				r.Get("/events/{id}/participants.csv", s.handleParticipantsCSV)
				r.Get("/events/{id}/calendar.ics", s.handleEventICS)
				r.Get("/events/{id}/qr.svg", s.handleEventQR)
				r.Get("/events/{id}/qr-stats", s.handleEventQRStats)
				r.Post("/events/{id}/review", s.handleReviewEvent)
				r.Delete("/events/{id}/review", s.handleDeleteEventReview)
				r.Get("/antennas", s.handleAntennas)
				r.Post("/antennas", s.handleCreateAntenna)
				r.Put("/antennas/{id}", s.handleUpdateAntenna)
				r.Delete("/antennas/{id}", s.handleDeleteAntenna)
				r.Get("/antennas/{id}/posts", s.handleAntennaPosts)
				r.Post("/rides", s.handleCreateRide)
				r.Get("/rides", s.handleRides)
				r.Get("/rides/{id}", s.handleGetRide)
				r.Delete("/rides/{id}", s.handleDeleteRide)
				r.Post("/rides/{id}/request", s.handleRequestSeat)
				r.Delete("/rides/{id}/request", s.handleLeaveRide)
				r.Get("/rides/{id}/requests", s.handleRideRequests)
				r.Post("/rides/{id}/requests/{uid}", s.handleDecideSeat)
				r.Post("/articles", s.handleCreateArticle)
				r.Get("/articles", s.handleArticles)
				r.Get("/articles/mine", s.handleMyArticles)
				r.Post("/articles/preview", s.handlePreviewArticle)
				r.Get("/articles/{id}", s.handleGetArticle)
				r.Patch("/articles/{id}", s.handleUpdateArticle)
				r.Delete("/articles/{id}", s.handleDeleteArticle)
				r.Get("/events/{id}/contacts", s.handleHikeContacts)
				r.Post("/events/{id}/contacts", s.handleAddHikeContact)
				r.Delete("/events/{id}/contacts/{cid}", s.handleDeleteHikeContact)
				r.Post("/events/{id}/returned", s.handleReturned)
				r.Get("/nearby", s.handleNearby)
				r.Post("/nearby", s.handleNearby)
				r.Delete("/nearby", s.handleNearby)
				r.Post("/companions", s.handleCreateCompanionAd)
				r.Get("/companions", s.handleCompanionAds)
				r.Get("/companions/mine", s.handleMyCompanionAds)
				r.Get("/companions/{id}", s.handleGetCompanionAd)
				r.Patch("/companions/{id}", s.handleCloseCompanionAd)
				r.Delete("/companions/{id}", s.handleDeleteCompanionAd)
				r.Post("/companions/{id}/reply", s.handleReplyCompanionAd)

				// API для разработчиков: приложения, согласие, боты, Callback API
				r.Get("/oauth/authorize", s.handleAuthorizeInfo)
				r.Post("/oauth/authorize", s.handleAuthorize)
				r.Get("/apps", s.handleMyApps)
				r.Get("/programs/{kind}", s.platformPrograms)
				r.Post("/programs/{kind}", s.platformPrograms)
				r.Get("/programs/{kind}/{project}", s.platformPrograms)
				r.Patch("/programs/{kind}/{project}", s.platformPrograms)
				r.Get("/programs/{kind}/{project}/submissions", s.platformPrograms)
				r.Post("/programs/{kind}/{project}/submissions", s.platformPrograms)
				r.Patch("/programs/{kind}/{project}/submissions/{submission}", s.platformPrograms)
				r.Get("/app-directory", s.handleAppDirectory)
				r.Get("/app-directory/{id}/android", s.handleAndroidRuntime)
				r.Post("/app-directory/{id}/android", s.handleAndroidRuntime)
				r.Post("/app-directory/{id}/android/{session}", s.handleAndroidRuntime)
				r.Delete("/app-directory/{id}/android/{session}", s.handleAndroidRuntime)
				r.Get("/app-directory/categories", s.handleAppDirectory)
				r.Post("/app-directory/nocode", s.handleAppDirectory)
				r.Post("/app-directory/hosted", s.handleAppDirectory)
				r.Post("/app-directory/{id}/launch", s.handleHostedLaunch)
				r.Get("/app-directory/{id}/previews", s.handleAppPreviews)
				r.Post("/app-directory/{id}/previews", s.handleAppPreviews)
				r.Delete("/app-directory/{id}/previews/{preview}", s.handleAppPreviews)
				r.Get("/app-directory/{id}/content", s.handleAppDirectory)
				r.Get("/app-directory/{id}", s.handleAppDirectory)
				r.Put("/app-directory/{id}", s.handleAppDirectory)
				r.Get("/app-directory/{id}/editors", s.handleAppDirectory)
				r.Post("/app-directory/{id}/editors", s.handleAppDirectory)
				r.Post("/app-directory/{id}/invitation", s.handleAppDirectory)
				r.Get("/communities/{cid}/apps", s.handleCommunityApps)
				r.Post("/communities/{cid}/apps", s.handleCommunityApps)
				r.Post("/apps", s.handleCreateApp)
				r.Get("/apps/{id}", s.handleGetApp)
				r.Patch("/apps/{id}", s.handleUpdateApp)
				r.Delete("/apps/{id}", s.handleDeleteApp)
				r.Post("/apps/{id}/secret", s.handleRotateAppSecret)
				r.Get("/users/me/authorized-apps", s.handleAuthorizedApps)
				r.Delete("/users/me/authorized-apps/{id}", s.handleRevokeAuthorizedApp)
				r.Get("/communities/{id}/bot/tokens", s.handleBotTokens)
				r.Post("/communities/{id}/bot/tokens", s.handleCreateBotToken)
				r.Delete("/communities/{id}/bot/tokens/{tid}", s.handleRevokeBotToken)
				r.Get("/communities/{id}/callback", s.handleGetCallback)
				r.Put("/communities/{id}/callback", s.handleSetCallback)
				r.Delete("/communities/{id}/callback", s.handleDeleteCallback)
				r.Post("/communities/{id}/callback/confirm", s.handleConfirmCallback)

				// поиск и жалобы
				r.Get("/search", s.handleSearch)
				r.Get("/users/me/support-sharing", s.handleActivitySharing)
				r.Put("/users/me/support-sharing", s.handleActivitySharing)
				r.Get("/search/history", s.handleSearchHistory)
				r.Delete("/search/history", s.handleSearchHistory)
				r.Put("/search/history", s.handleSearchHistory)
				r.Post("/search/history", s.handleSearchHistory)
				r.Get("/search/geo", s.handleGeoSearch)
				r.Put("/photos/{id}/location", s.handleContentLocation)
				r.Put("/posts/{id}/location", s.handleContentLocation)
				r.Get("/video-feed", s.handleVideoFeed)
				r.Get("/videos/{vid}/saved", s.handleSavedVideo)
				r.Put("/videos/{vid}/saved", s.handleSavedVideo)
				r.Delete("/videos/{vid}/saved", s.handleSavedVideo)
				r.Get("/discover/communities", s.handleDiscoverCommunities)
				r.Delete("/notifications/{id}", s.handleNotificationRemove)
				r.Post("/notifications/{id}/mute", s.handleNotificationMute)
				r.Post("/reports", s.handleCreateReport)
				r.Get("/reports/mine", s.myReports)
				r.Post("/reports/{id}/appeal", s.submitAppeal)

				r.Route("/staff", func(r chi.Router) {
					r.Use(s.audit)
					r.Post("/private/reviews", s.handleCreateStaffReview)
					r.Post("/activity/resolve", s.resolveStaffLink)
					r.Get("/private/reviews/{review}/search", s.handleStaffSearchHistory)
					r.Get("/private/reviews/{review}/access/{scope}", s.handleActivityStatus)
					r.Get("/private/reviews/{review}/logins", s.staffActivity("logins"))
					r.Get("/private/reviews/{review}/videos", s.staffActivity("videos"))
					r.Get("/private/reviews/{review}/music", s.staffActivity("music"))
					r.Get("/search/statistics", s.handleSearchStatistics)
					r.Delete("/private/reviews/{review}", s.handleCloseStaffReview)
					r.Get("/private/reviews/{review}/conversations", s.handleStaffConversations)
					r.Get("/private/reviews/{review}/conversations/{conversation}", s.handleStaffMessages)
					r.Get("/private/reviews/{review}/photos", s.handleStaffPhotos)
					r.Get("/private/reviews/{review}/photos/{media}", s.handleStaffPhoto)
					r.With(requirePermission("access.manage")).Get("/permissions", s.handleStaffCatalog)
					r.With(requirePermission("access.manage")).Get("/users/{id}/permissions", s.handleStaffAccess)
					r.With(requirePermission("access.manage")).Put("/users/{id}/permissions", s.handleStaffAccess)
				})

				// модерация
				r.Route("/mod", func(r chi.Router) {
					r.Use(s.audit)
					r.With(requirePermission("security.read")).Get("/alerts", s.handleAlerts)
					r.With(requirePermission("security.manage")).Post("/alerts/clear", s.handleClearAlerts)
					r.With(requirePermission("security.manage")).Post("/alerts/{id}/ack", s.handleAckAlert)
					r.With(requirePermission("security.read")).Get("/users/{id}/security-events", s.handleStaffSecurityEvents)
					r.With(requirePermission("security.manage")).Post("/users/{id}/security-events/clear", s.handleClearSecurityEvents)
					r.With(requirePermission("ads.read")).Get("/ads/campaigns", s.adList(true))
					r.With(requirePermission("ads.manage")).Post("/ads/campaigns/{id}/action", s.adAction(true))
					r.With(requirePermission("reports.read")).Get("/reports", s.handleModReports)
					r.With(requirePermission("reports.read"), requirePermission("reports.resolve")).Get("/appeals", s.pendingAppeals)
					r.With(requirePermission("reports.read"), requirePermission("reports.resolve")).Post("/reports/{id}/review-appeal", s.reviewAppeal)
					r.With(requirePermission("reports.read")).Get("/reports/{id}/conversation", s.handleReportConversation)
					r.With(requirePermission("reports.resolve")).Post("/reports/{id}/resolve", s.handleResolveReport)
					r.With(requirePermission("users.ban")).Post("/users/{id}/ban", s.handleBan)
					r.With(requirePermission("users.ban")).Post("/users/{id}/unban", s.handleUnban)
					r.With(requirePermission("content.restrict")).Post("/{type}/{id}/hide", s.handleSetHidden(true))
					r.With(requirePermission("content.restrict")).Post("/{type}/{id}/unhide", s.handleSetHidden(false))
					r.With(requirePermission("audit.read")).Get("/log", s.handleModLog)
					r.With(requirePermission("notices.manage")).Post("/notices", s.handleCreateNotice)
					r.With(requirePermission("notices.manage")).Patch("/notices/{id}", s.handleUpdateNotice)
					r.With(requirePermission("notices.manage")).Delete("/notices/{id}", s.handleDeleteNotice)
				})
				r.Route("/admin", func(r chi.Router) {
					r.Use(s.audit)
					r.With(requireAnyPermission("localization.edit", "localization.publish")).Get("/localization/{locale}", s.localization(true))
					r.With(requirePermission("localization.edit")).Put("/localization/{locale}/{key}", s.changeTranslation("edit"))
					r.With(requirePermission("localization.publish")).Post("/localization/{locale}/{key}/review", s.changeTranslation("review"))
					r.With(requirePermission("localization.publish")).Post("/localization/{locale}/{key}/publish", s.changeTranslation("publish"))
					r.With(requirePermission("support.read")).Get("/tickets", s.tickets(true))
					r.With(requirePermission("support.assign")).Get("/tickets/assignees", s.ticketAssignees)
					r.With(requirePermission("support.read")).Get("/tickets/{ticket}", s.tickets(true))
					r.With(requirePermission("support.reply")).Post("/tickets/{ticket}", s.tickets(true))
					r.With(requirePermission("support.read")).Patch("/tickets/{ticket}", s.tickets(true))
					r.With(requirePermission("system.manage")).Get("/view-counts/{kind}/{target}", s.handleViewAdjustment)
					r.With(requirePermission("system.manage")).Put("/view-counts/{kind}/{target}", s.handleViewAdjustment)
					r.With(requirePermission("analytics.read")).Get("/stats", s.handleAdminStats)
					r.With(requirePermission("analytics.read")).Get("/audience", s.audience)
					r.With(requirePermission("system.read")).Get("/recommendations", s.handleRecommendationPolicy)
					r.With(requirePermission("system.manage")).Put("/recommendations", s.handleRecommendationPolicy)
					r.With(requirePermission("users.read"), requirePermission("analytics.read")).Get("/users/{id}/audience", s.audienceCard)
					r.With(requirePermission("analytics.read")).Get("/media-analytics", s.handleMediaAnalytics)
					r.With(requirePermission("system.read")).Get("/live/health", s.handleLiveHealth)
					r.With(requirePermission("releases.manage")).Get("/android-releases/{channel}", s.androidStatus)
					r.With(requirePermission("releases.manage")).Post("/android-releases/{channel}/publish", s.androidCommit)
					r.With(requirePermission("releases.manage")).Put("/android-releases/{channel}/rollout", s.handleAndroidRollout)
					r.With(requirePermission("system.read")).Get("/communication-limits", s.handleCommunicationLimits)
					r.With(requirePermission("system.manage")).Put("/communication-limits", s.handleCommunicationLimits)
					r.With(requirePermission("system.read")).Get("/maps", s.handleMapSettings)
					r.With(requirePermission("system.manage")).Put("/maps", s.handleMapSettings)
					r.With(requirePermission("system.manage")).Post("/maps/check", s.handleMapSettings)
					r.With(requirePermission("finance.manage")).Get("/monetization", s.handleMonetization)
					checkout := r.With(requirePermission("finance.manage"), requirePermission("system.manage"))
					r.With(requirePermission("finance.manage")).Get("/finance", s.handleFinance)
					r.With(requirePermission("finance.manage")).Post("/finance/compare", s.handleComparePending)
					checkout.Post("/finance/{pid}/refund", s.handleFinanceRefund)
					r.With(requirePermission("finance.manage")).Post("/finance/{pid}/sync", s.handleFinanceSync)
					checkout.Get("/yookassa", s.handleCheckoutSettings)
					checkout.Put("/yookassa", s.handleSaveCheckout)
					checkout.Post("/yookassa/pause", s.handlePauseCheckout)
					checkout.Put("/yookassa/operator", s.handlePublishOperator)
					r.With(requirePermission("finance.manage")).Put("/monetization/plan", s.handleMonetizationPlan)
					r.With(requirePermission("system.read")).Get("/system", s.handleSystem)
					r.With(requirePermission("system.manage")).Get("/antivirus", s.antivirusSettings)
					r.With(requirePermission("system.manage")).Put("/antivirus", s.antivirusSettings)
					r.With(requirePermission("system.manage")).Post("/antivirus/test", s.antivirusSettings)
					r.With(requirePermission("system.read")).Get("/network-design", s.handleDesign)
					r.With(requirePermission("system.manage")).Put("/network-design", s.handleDesign)
					r.With(requirePermission("system.read")).Get("/site", s.handleGetSite)
					r.With(requirePermission("system.manage")).Put("/site", s.handlePutSite)
					r.With(requirePermission("system.read")).Get("/android-runtime", s.handleGetAndroidSettings)
					r.With(requirePermission("system.manage")).Put("/android-runtime", s.handlePutAndroidSettings)
					r.With(requirePermission("ads.read")).Get("/ads/settings", s.adSettings)
					r.With(requirePermission("ads.manage")).Put("/ads/settings", s.adSettings)
					r.With(requirePermission("system.read")).Get("/ai", s.handleGetAI)
					r.With(requirePermission("system.manage")).Put("/ai", s.handlePutAI)
					r.With(requirePermission("system.manage")).Post("/ai/test", s.handleTestAI)
					r.With(requirePermission("system.read")).Get("/smtp", s.handleGetSMTP)
					r.With(requirePermission("system.manage")).Put("/smtp", s.handlePutSMTP)
					r.With(requirePermission("system.read")).Get("/turn", s.handleGetTURN)
					r.With(requirePermission("system.manage")).Put("/turn", s.handlePutTURN)
					r.With(requirePermission("system.read")).Get("/kubernetes", s.handleKubernetes)
					r.With(requirePermission("users.read")).Get("/users", s.handleAdminUsers)
					r.With(requirePermission("users.read")).Get("/user-cities", s.handleAdminCities)
					r.With(requirePermission("users.read")).Get("/notification-recipients", s.handleAdminNotificationCount)
					r.With(requirePermission("users.manage")).Post("/notifications", s.handleAdminNotificationBatch)
					r.With(requirePermission("users.read")).Get("/notifications/{request}", s.handleAdminNotificationBatchStatus)
					r.With(requirePermission("users.read")).Get("/users/{id}", s.handleAdminUser)
					r.With(requirePermission("users.manage")).Post("/users/{id}/notifications", s.handleAdminNotification)
					r.With(requirePermission("users.manage")).Post("/users/{id}/password-reset", s.handleAdminPasswordReset)
					r.With(requirePermission("users.manage")).Post("/users/{id}/revoke-sessions", s.handleAdminRevokeSessions)
					r.With(requirePermission("audit.read")).Get("/audit", s.handleAuditLog)
					r.With(requirePermission("audit.read")).Post("/audit/clear", s.handleClearAuditView)
					r.With(requirePermission("security.read")).Get("/security-events", s.handleAllSecurityEvents)
					r.With(requirePermission("security.manage")).Post("/security-events/clear", s.handleClearAllSecurityEvents)
					r.With(requirePermission("audit.read")).Get("/audit/verify", s.handleAuditVerify)
					r.With(requirePermission("security.read")).Get("/alerts", s.handleAlerts)
					r.With(requirePermission("security.manage")).Post("/alerts/clear", s.handleClearAlerts)
					r.With(requirePermission("security.manage")).Post("/users/{id}/security-events/clear", s.handleClearSecurityEvents)
					r.With(requirePermission("security.manage")).Post("/alerts/{id}/ack", s.handleAckAlert)
					r.With(requirePermission("access.manage")).Put("/users/{id}/role", s.handleSetRole)
					r.With(requirePermission("users.manage")).Put("/users/{id}/account-label", s.handleSetAccountLabel)
					r.With(requirePermission("verification.manage")).Get("/verifications", s.handleVerificationQueue)
					r.With(requirePermission("verification.manage")).Put("/verifications/{id}", s.handleVerificationDecision)
					r.With(requirePermission("finance.manage")).Post("/users/{id}/balance", s.handleAdminBalance)
					r.With(requirePermission("users.manage")).Put("/users/{id}/profile", s.handleAdminProfile)
					r.With(requirePermission("users.manage")).Put("/users/{id}/password", s.handleAdminSetPassword)
					r.With(requirePermission("finance.manage")).Post("/wallet/mint", s.handleMint)
					r.With(requirePermission("security.read")).Get("/vulnerability-reports", s.handleVulnList)
					r.With(requirePermission("security.manage")).Patch("/vulnerability-reports/{id}", s.handleVulnStatus)
				})
			})

			// уведомления ЮKassa — без входа; проверка по IP и через API
			r.Post("/payments/yookassa", s.handleYooKassaWebhook)

			// что включено на сервере (карта и т. п.) — без входа
			r.Get("/client-config", s.handleClientConfig)
			r.Get("/showcase", s.handleShowcase)
			r.Get("/legal", s.handleLegal)

			// приём сообщений об уязвимостях — без входа в аккаунт
			r.Post("/security/vulnerability-reports", s.handleVulnReport)
		})
	})

	// Загрузка фото: свой лимит тела (10 MiB) и таймаут подлиннее.
	r.With(deadlines(3*time.Minute), middleware.Timeout(170*time.Second), s.requireAuth).Post("/api/v1/ai/generate", s.handleGenerateAI)
	r.With(deadlines(3*time.Minute), middleware.Timeout(150*time.Second), s.requireAuth, limitMiddleware(s.limiter("assistant-file", .1, 5))).Post("/api/v1/ai/extract", s.handleAssistantExtract)
	r.With(deadlines(3*time.Minute), middleware.Timeout(170*time.Second), s.requireAuth, limitBody(1024), limitMiddleware(s.limiter("video-summary", .2, 8))).Post("/api/v1/videos/{vid}/summary", s.handleVideoSummary)
	r.With(deadlines(90*time.Second), middleware.Timeout(60*time.Second), s.requireAuth).
		Post("/api/v1/media", s.handleUpload)
	// Загрузка музыки: до 50 МБ, перекодирование до нескольких минут.
	r.With(deadlines(10*time.Minute), middleware.Timeout(9*time.Minute), s.requireAuth).
		Post("/api/v1/tracks", s.handleUploadTrack)
	r.With(deadlines(90*time.Second), s.requireAuth).Post("/api/v1/tracks/{tid}/cover", s.handleUploadTrackCover)
	r.Get("/audio-covers/{file}", s.handleServeTrackCover)
	// Загрузка видео: до 1 ГБ потоком на диск, обработка — в фоне.
	r.With(deadlines(60*time.Minute), s.requireAuth, requirePermission("releases.manage"), s.audit).Post("/api/v1/admin/android-releases/{channel}/draft", s.androidStage)
	r.With(deadlines(60*time.Minute)).Get("/static/downloads/android/{file}", s.androidDownload)
	r.With(deadlines(60*time.Minute)).Head("/static/downloads/android/{file}", s.androidDownload)
	r.With(deadlines(60*time.Minute), s.requireAuth).Post("/api/v1/videos", s.handleUploadVideo)
	r.With(deadlines(5*time.Minute), s.requireAuth).Post("/api/v1/stories/video", func(w http.ResponseWriter, r *http.Request) {
		s.receiveVideo(w, r, true)
	})
	// HLS: плейлисты, сегменты, превью.
	r.With(deadlines(10*time.Minute), s.videoMediaAuth).Get("/video/{vid}/{file}", s.handleServeVideo)
	r.With(deadlines(10*time.Minute), s.requireAuth).Post("/api/v1/resumable-videos/{upload}/complete", s.handleResumable)
	r.With(deadlines(10*time.Minute), limitBody(1<<20), s.requireAuth).Post("/api/v1/videos/{vid}/edit-media", s.handleEditVideoMedia)

	// Документы: до 50 МБ.
	r.With(deadlines(10*time.Minute), middleware.Timeout(9*time.Minute), s.requireAuth).
		Post("/api/v1/call-rooms/{rid}/recordings/{recording}", s.handleCallRecordings)
	r.With(deadlines(10*time.Minute), middleware.Timeout(9*time.Minute), s.requireAuth).
		Post("/api/v1/documents", s.handleUploadDocument)

	// GPX-треки: до 15 МБ, разбор в памяти потоком.
	r.With(deadlines(5*time.Minute), middleware.Timeout(4*time.Minute), s.requireAuth).
		Post("/api/v1/routes", s.handleUploadRoute)

	// Тайлы карты через свой прокси с кешем (без входа: нужны и публичным страницам).
	r.With(deadlines(30*time.Second)).Get("/tiles/{z}/{x}/{y}", s.handleTile)

	// Голосовые сообщения: до 5 МБ.
	r.With(deadlines(5*time.Minute), middleware.Timeout(4*time.Minute), s.requireAuth).
		Post("/api/v1/voice", s.handleUploadVoice)
	r.With(deadlines(3*time.Minute), middleware.Timeout(2*time.Minute), s.requireAuth).Post("/api/v1/conversations/{id}/messages/{mid}/transcribe", s.handleVoiceTranscript)
	r.With(deadlines(3*time.Minute), middleware.Timeout(2*time.Minute), s.requireAuth).Post("/api/v1/conversations/{id}/messages/{mid}/translate", s.handleChatTranslation)
	r.With(deadlines(5*time.Minute), middleware.Timeout(4*time.Minute), s.requireAuth).Post("/api/v1/video-messages", s.handleUploadVideoMessage)

	// Отдача аудио — публичная, для <audio>, с перемоткой (Range).
	r.With(deadlines(30*time.Minute)).Get("/audio/{file}", s.handleServeAudio)

	// Отдача фото — публичная, для тегов <img>.
	r.With(deadlines(60*time.Second), s.mediaAuth).Get("/media/{id}/{size}", s.handleServeMedia)
	r.With(deadlines(30*time.Minute), s.mediaAuth).Get("/video/live/{lid}/recording", s.handleLiveRecording)

	// Фронтенд: файлы и все «страничные» адреса.
	r.With(deadlines(5*time.Minute)).Get("/static/language/*", s.handleTranslationAsset)
	r.With(deadlines(60*time.Second)).Get("/static/*", s.handleStatic)
	r.Get("/sw.js", s.handleServiceWorker)
	r.Get("/manifest.webmanifest", s.handleManifest)
	r.NotFound(s.handleSPA)

	// WebSocket — долгоживущее соединение: дедлайны снимаем, живость
	// соединения проверяется ping-ами.
	r.With(deadlines(0)).Get("/api/v1/ws", s.handleWS)

	return r
}
