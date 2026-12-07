package com.socialnet.mobile

import android.app.*
import android.content.*
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import androidx.media3.session.*
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.*
import java.io.ByteArrayOutputStream

/** Owns the ExoPlayer engine and one logical queue, independent of Compose screens. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class MusicPlaybackService : MediaSessionService() {
    private lateinit var music: MusicSession
    private lateinit var sessionPlayer: MusicSessionPlayer
    private var session: MediaSession? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var artworkKey = ""
    private var artworkJob: Job? = null
    private var pausedSince = 0L
    private var lastSaved: Boolean? = null
    private val saveCommand = SessionCommand("socialnet.music.save", Bundle.EMPTY)
    private val stopCommand = SessionCommand("socialnet.music.close", Bundle.EMPTY)
    private val noisy = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) { music.pausePlayback() }
    }

    override fun onCreate() {
        super.onCreate()
        music = MusicSession.get(this); music.attachHost()
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel("music", "Музыка", NotificationManager.IMPORTANCE_LOW))
        setMediaNotificationProvider(DefaultMediaNotificationProvider.Builder(this)
            .setNotificationId(2301).setChannelId("music").build().apply { setSmallIcon(R.drawable.ic_music_notification) })
        sessionPlayer = MusicSessionPlayer(music)
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).setAction(MainActivity.OPEN_MUSIC)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        session = MediaSession.Builder(this, sessionPlayer).setSessionActivity(open)
            .setCallback(object : MediaSession.Callback {
                override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
                    if (!allowed(session, controller)) return MediaSession.ConnectionResult.reject()
                    return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                        .setAvailableSessionCommands(MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS
                            .buildUpon().add(saveCommand).add(stopCommand).build()).build()
                }
                override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo,
                    customCommand: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
                    when (customCommand.customAction) {
                        saveCommand.customAction -> music.toggleSaved()
                        stopCommand.customAction -> { music.close(); stopPlaybackHost() }
                        else -> return Futures.immediateFuture(SessionResult(SessionError.ERROR_NOT_SUPPORTED))
                    }
                    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
                }
            }).build()
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy,
            IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(noisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
        music.changed = { update() }
        scope.launch {
            var count = 0
            while (isActive) {
                music.tick()
                if (count++ % 10 == 0) update()
                if (!music.playRequested && !music.loading) {
                    if (pausedSince == 0L) pausedSince = SystemClock.elapsedRealtime()
                    if (SystemClock.elapsedRealtime() - pausedSince > 300_000) { stopPlaybackHost(); break }
                } else pausedSince = 0
                delay(100)
            }
        }
    }

    private fun allowed(session: MediaSession, controller: MediaSession.ControllerInfo) =
        controller.packageName == packageName || controller.isTrusted || session.isMediaNotificationController(controller)

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? =
        session?.takeIf { allowed(it, controllerInfo) }

    private fun stopPlaybackHost() {
        // Media3 retains foreground status briefly after pause. Disable that timeout,
        // and release bound controllers, before requesting service destruction.
        music.pausePlayback(); music.releaseController()
        pauseAllPlayersAndStopSelf()
        session?.release(); session = null
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        if (!isPlaybackOngoing || !music.playing) stopPlaybackHost()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Meet the foreground deadline during auth/source resolution. Media3 takes over
        // the SAME notification ID, so there is never a second playback notification.
        if (intent?.action in listOf("load", "play", "prepare")) {
            startForeground(2301, Notification.Builder(this, "music")
                .setSmallIcon(R.drawable.ic_music_notification).setContentTitle("Музыка")
                .setContentText("Подготовка воспроизведения…").setOnlyAlertOnce(true).build())
        }
        val result = super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            "load" -> music.load()
            "play" -> music.resumePlayback()
            "prepare" -> music.preparePlayback()
        }
        update()
        return result
    }

    private fun update() {
        val cover = musicCoverURL(music.current, ArtworkVariant.LARGE)
        val key = music.current?.optString("id").orEmpty() + ":" + cover
        if (key != artworkKey) {
            artworkKey = key; sessionPlayer.artwork = null; artworkJob?.cancel()
            if (cover.isNotBlank()) artworkJob = scope.launch {
                // Retry only temporary failures. A changed track cancels this job;
                // the key check also prevents a late image from replacing a newer cover.
                for (attempt in 0..2) {
                    try {
                        val api = MobileSync.get(this@MusicPlaybackService).api
                        val bytes = api.download(api.mediaPath(cover))
                        val thumbnail = withContext(Dispatchers.Default) {
                            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                            val options = BitmapFactory.Options().apply {
                                inSampleSize = artworkSampleSize(bounds.outWidth, bounds.outHeight, 768)
                            }
                            val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                                ?: return@withContext null
                            try { ByteArrayOutputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 92, it); it.toByteArray() } }
                            finally { bitmap.recycle() }
                        }
                        if (artworkKey == key) { sessionPlayer.artwork = thumbnail; sessionPlayer.refresh() }
                        break
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) {
                        val transient = e is java.io.IOException || (e is ApiFailure && (e.status in 500..599 || e.status in listOf(408, 429)))
                        if (!transient || attempt == 2) break
                        // OfflineRead has a five-second backoff; wait past it before retrying.
                        delay(if (attempt == 0) 6_000 else 15_000)
                    }
                }
            }
        }
        if (lastSaved != music.saved) {
            lastSaved = music.saved
            session?.setMediaButtonPreferences(listOf(
                CommandButton.Builder(if (music.saved) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED)
                    .setDisplayName(if (music.saved) "Убрать из моей музыки" else "Добавить в мою музыку")
                    .setSessionCommand(saveCommand).setSlots(CommandButton.SLOT_OVERFLOW).build(),
                CommandButton.Builder(CommandButton.ICON_UNDEFINED).setIconResId(R.drawable.ic_music_close).setDisplayName("Закрыть плеер")
                    .setSessionCommand(stopCommand).setSlots(CommandButton.SLOT_OVERFLOW).build()))
        }
        sessionPlayer.refresh()
    }

    override fun onDestroy() {
        music.changed = null
        scope.cancel(); unregisterReceiver(noisy)
        session?.release(); session = null
        sessionPlayer.release(); music.detachHost()
        super.onDestroy()
    }
}
