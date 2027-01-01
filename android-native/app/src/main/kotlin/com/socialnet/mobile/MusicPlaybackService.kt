package com.socialnet.mobile

import android.app.*
import android.content.*
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.os.Build
import android.os.Binder
import android.os.Process
import android.content.pm.PackageManager
import androidx.compose.ui.graphics.toArgb
import androidx.core.app.NotificationCompat
import androidx.media3.common.Player
import com.google.common.collect.ImmutableList
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import com.google.android.gms.common.GoogleSignatureVerifier
import android.os.Bundle
import android.os.SystemClock
import androidx.media3.session.*
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.*
import java.io.ByteArrayOutputStream

internal const val MUSIC_NOTIFICATION_ID = 2301
private const val MUSIC_CHANNEL = "music"

/** Keep the same session, title and tap target while Media3 connects its notification controller. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal fun preparingMusicNotification(context: Context, session: MediaSession): Notification {
    val metadata = session.player.mediaMetadata
    return Notification.Builder(context, MUSIC_CHANNEL)
        .setSmallIcon(R.drawable.ic_music_notification)
        .setStyle(Notification.MediaStyle().setMediaSession(session.platformToken))
        .setCategory(Notification.CATEGORY_TRANSPORT)
        .setContentTitle(metadata.displayTitle ?: metadata.title ?: "Музыка")
        .setContentText(metadata.artist ?: "Подготовка воспроизведения…")
        .setContentIntent(session.sessionActivity)
        .setOnlyAlertOnce(true)
        .build()
}

/** Owns the ExoPlayer engine and one logical queue, independent of Compose screens. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class MusicPlaybackService : MediaLibraryService() {
    companion object {
        // The service is exported for Auto. Only the in-process player can send
        // the private foreground start commands, even with an explicit Intent.
        private val caller = Binder()
        internal fun playbackIntent(context: Context, action: String): Intent =
            Intent(context, MusicPlaybackService::class.java).setAction(action)
                .putExtras(Bundle().apply { putBinder("player", caller) })
    }
    private lateinit var music: MusicSession
    private lateinit var sessionPlayer: MusicSessionPlayer
    private var session: MediaLibrarySession? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var artworkKey = ""
    private var notificationShade: Int? = null
    private var artworkJob: Job? = null
    private var pausedSince = 0L
    private var lastButtons: MusicButtons? = null
    private var lastQueue: List<*>? = null
    private var lastDownloads: List<*>? = null
    private val saveCommand = SessionCommand("socialnet.music.save", Bundle.EMPTY)
    private val shuffleCommand = SessionCommand("socialnet.music.shuffle", Bundle.EMPTY)
    private val repeatCommand = SessionCommand("socialnet.music.repeat", Bundle.EMPTY)
    private val stopCommand = SessionCommand("socialnet.music.close", Bundle.EMPTY)
    private val noisy = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) { music.pausePlayback() }
    }

    override fun onCreate() {
        super.onCreate()
        music = MusicSession.get(this); music.attachHost()
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(MUSIC_CHANNEL, getString(R.string.music_playback_channel), NotificationManager.IMPORTANCE_LOW))
        // On Android 13+ SystemUI derives the media card from the session artwork.
        // Older devices can also use an explicit tint. Retain all Media3 actions.
        setMediaNotificationProvider(object : DefaultMediaNotificationProvider(
            this@MusicPlaybackService, { MUSIC_NOTIFICATION_ID }, MUSIC_CHANNEL, R.string.music_playback_channel
        ) {
            init { setSmallIcon(R.drawable.ic_music_notification) }

            override fun addNotificationActions(
                mediaSession: MediaSession, mediaButtons: ImmutableList<CommandButton>,
                builder: NotificationCompat.Builder, actionFactory: MediaNotification.ActionFactory
            ): IntArray {
                notificationShade?.let { builder.setColor(it).setColorized(true) }
                return super.addNotificationActions(mediaSession, mediaButtons, builder, actionFactory)
            }
        })
        sessionPlayer = MusicSessionPlayer(music)
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).setAction(MainActivity.OPEN_MUSIC)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val librarySession = MediaLibrarySession.Builder(this, sessionPlayer,
            object : MusicCarLibrary(this@MusicPlaybackService, music, scope) {
                override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
                    val local = controller.uid == Process.myUid()
                    val car = isCar(session, controller)
                    if (!local && !car && !controller.isTrusted) return MediaSession.ConnectionResult.reject()
                    val commands = if (local || car) MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS
                        else MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS
                    val player = MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS.buildUpon()
                    if (!local && !car) player.remove(Player.COMMAND_SET_MEDIA_ITEM)
                    return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                        .setAvailablePlayerCommands(player.build())
                        .setAvailableSessionCommands(if (local) commands.buildUpon()
                            .add(saveCommand).add(stopCommand).add(shuffleCommand).add(repeatCommand).build() else commands).build()
                }
                override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo,
                    customCommand: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
                    if (controller.uid != Process.myUid())
                        return Futures.immediateFuture(SessionResult(SessionError.ERROR_PERMISSION_DENIED))
                    when (customCommand.customAction) {
                        saveCommand.customAction -> music.toggleSaved()
                        shuffleCommand.customAction -> music.changeShuffle(!music.shuffle)
                        repeatCommand.customAction -> music.cycleRepeat()
                        stopCommand.customAction -> { music.close(); stopPlaybackHost() }
                        else -> return Futures.immediateFuture(SessionResult(SessionError.ERROR_NOT_SUPPORTED))
                    }
                    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
                }
            }).setSessionActivity(open).build()
        session = librarySession
        // Playback can start and the UI can go to the background before its controller connects.
        addSession(librarySession)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy,
            IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(noisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
        music.changed = { update() }
        scope.launch { observeListening(MobileSync.get(this@MusicPlaybackService), music) }
        scope.launch {
            var nextRefresh = 0L
            while (isActive) {
                music.tick()
                val now = SystemClock.elapsedRealtime()
                if (now >= nextRefresh) {
                    update()
                    nextRefresh = now + 1_000L
                }
                if (!music.playRequested && !music.loading) {
                    if (pausedSince == 0L) pausedSince = SystemClock.elapsedRealtime()
                    if (SystemClock.elapsedRealtime() - pausedSince > 300_000) {
                        stopPlaybackHost()
                        pausedSince = 0L
                    }
                } else pausedSince = 0
                delay(if (music.playRequested || music.playing || music.loading) 100L else 1_000L)
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun isCar(session: MediaSession, controller: MediaSession.ControllerInfo): Boolean {
        if (session.isAutomotiveController(controller)) return controller.isTrusted && controller.isPackageNameVerified
        if (!session.isAutoCompanionController(controller)) return false
        // Legacy platform browsers do not always set isPackageNameVerified.
        return runCatching {
            val info = packageManager.getPackageInfo(controller.packageName, PackageManager.GET_SIGNATURES)
            info.applicationInfo?.uid == controller.uid &&
                GoogleSignatureVerifier.getInstance(this).isGooglePublicSignedPackage(info)
        }.getOrDefault(false)
    }

    // Legacy MediaBrowser binds with a placeholder identity. The real UID is
    // available in onConnect, which gates both browsing and playback commands.
    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? =
        session?.takeIf { controllerInfo.uid == Process.myUid() || controllerInfo.isTrusted ||
            (controllerInfo.uid == -1 && controllerInfo.packageName == MediaSession.ControllerInfo.LEGACY_CONTROLLER_PACKAGE_NAME) ||
            isCar(it, controllerInfo) }

    private fun stopPlaybackHost() {
        // Media3 retains foreground status briefly after pause. Disable that timeout,
        // and release bound controllers, before requesting service destruction.
        endListening()
        music.pausePlayback(); music.releaseController()
        // A bound car browser may continue using this session after stopSelf.
        pauseAllPlayersAndStopSelf()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // isPlaying is false during buffering, track changes and authorization refresh.
        if (!music.playRequested && !music.playing) stopPlaybackHost()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Meet the foreground deadline during auth/source resolution. Media3 takes over
        // the SAME notification ID, so there is never a second playback notification.
        val action = intent?.action?.takeIf { it in listOf("load", "play", "prepare") &&
            intent.extras?.getBinder("player") === caller }
        if (action != null && !isPlaybackOngoing) {
            startForeground(MUSIC_NOTIFICATION_ID, preparingMusicNotification(this, checkNotNull(session)))
        }
        val result = super.onStartCommand(intent, flags, startId)
        when (action) {
            "load" -> music.load()
            "play" -> music.resumePlayback()
            "prepare" -> music.preparePlayback()
        }
        update()
        return result
    }

    private fun update() {
        if (lastQueue !== music.queue) {
            lastQueue = music.queue
            session?.notifyChildrenChanged("queue", music.queue.size, null)
        }
        if (lastDownloads !== music.downloads) {
            lastDownloads = music.downloads
            session?.notifyChildrenChanged("offline", music.downloads.size, null)
        }
        val id = music.current?.optString("id").orEmpty()
        val covers = playerArtCandidates(id, ArtworkVariant.LARGE, musicArtworkUrls(music.current, ArtworkVariant.LARGE))
        val key = id + ":" + covers.joinToString("|")
        if (key != artworkKey) {
            artworkKey = key; sessionPlayer.artwork = null; notificationShade = null; artworkJob?.cancel()
            if (covers.isNotEmpty()) artworkJob = scope.launch {
                // Retry only temporary failures. A changed track cancels this job;
                // the key check also prevents a late image from replacing a newer cover.
                for (attempt in 0..2) {
                    try {
                        val api = MobileSync.get(this@MusicPlaybackService).api
                        val artwork = playerArt(covers) { cover ->
                            val bytes = api.download(api.mediaPath(cover))
                            withContext(Dispatchers.Default) {
                                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                                val options = BitmapFactory.Options().apply {
                                    inSampleSize = artworkSampleSize(bounds.outWidth, bounds.outHeight, 768)
                                }
                                val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                                    ?: return@withContext null
                                try {
                                    val shade = if (Build.VERSION.SDK_INT < 33)
                                        musicCoverShade(bitmap.width, bitmap.height, bitmap::getPixel).toArgb() else null
                                    val thumbnail = ByteArrayOutputStream().use {
                                        bitmap.compress(Bitmap.CompressFormat.JPEG, 92, it)
                                        it.toByteArray()
                                    }
                                    thumbnail to shade
                                } finally { bitmap.recycle() }
                            }
                        }
                        if (artworkKey == key) {
                            val thumbnail = artwork?.first
                            notificationShade = artwork?.second
                            sessionPlayer.artwork = thumbnail
                            sessionPlayer.refresh()
                            MusicWidgetProvider.publish(this@MusicPlaybackService, music, thumbnail)
                        }
                        break
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) {
                        val transient = temporaryArtFailure(e) && !(e is ApiFailure && e.status == 429)
                        if (!transient || attempt == 2) break
                        // OfflineRead has a five-second backoff; wait past it before retrying.
                        delay(if (attempt == 0) 6_000 else 15_000)
                    }
                }
            }
        }
        val buttons = MusicButtons(music.saved, music.lockAction, music.shuffle, music.repeatAll, music.repeat)
        if (buttons != lastButtons) {
            lastButtons = buttons
            val favorite = CommandButton.Builder(if (buttons.saved) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED)
                .setDisplayName(if (buttons.saved) "Убрать из моей музыки" else "Добавить в мою музыку")
                .setSessionCommand(saveCommand).setSlots(CommandButton.SLOT_OVERFLOW).build()
            val close = CommandButton.Builder(CommandButton.ICON_UNDEFINED)
                .setIconResId(R.drawable.ic_music_close).setDisplayName("Закрыть плеер")
                .setSessionCommand(stopCommand).setSlots(CommandButton.SLOT_OVERFLOW).build()
            val action = when (buttons.mode) {
                "shuffle" -> CommandButton.Builder(if (buttons.shuffle) CommandButton.ICON_SHUFFLE_ON else CommandButton.ICON_SHUFFLE_OFF)
                    .setDisplayName(if (buttons.shuffle) "По порядку" else "Перемешать")
                    .setSessionCommand(shuffleCommand).setSlots(CommandButton.SLOT_OVERFLOW).build()
                "repeat" -> CommandButton.Builder(when {
                    buttons.one -> CommandButton.ICON_REPEAT_ONE
                    buttons.all -> CommandButton.ICON_REPEAT_ALL
                    else -> CommandButton.ICON_REPEAT_OFF
                }).setDisplayName(when {
                    buttons.one -> "Без повтора"
                    buttons.all -> "Повторять трек"
                    else -> "Повторять очередь"
                }).setSessionCommand(repeatCommand).setSlots(CommandButton.SLOT_OVERFLOW).build()
                else -> close
            }
            session?.setMediaButtonPreferences(listOf(favorite,action))
        }
        sessionPlayer.refresh()
        MusicWidgetProvider.publish(this, music, sessionPlayer.artwork)
    }

    override fun onDestroy() {
        endListening()
        music.changed = null
        scope.cancel(); unregisterReceiver(noisy)
        session?.release(); session = null
        sessionPlayer.release(); music.detachHost()
        MusicWidgetProvider.publish(this, music, sessionPlayer.artwork)
        super.onDestroy()
    }
}
