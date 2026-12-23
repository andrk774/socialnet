package com.socialnet.mobile

import android.app.Instrumentation
import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.MediaController as PlatformController
import android.os.ParcelFileDescriptor
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.TimeUnit

/** Runs only on an isolated emulator with no real login; never touches a user's library. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal fun verifyMedia3Playback(i: Instrumentation, phase: String): String {
    // Google APIs images can have a device-like model and fingerprint.
    val emulator = ParcelFileDescriptor.AutoCloseInputStream(
        i.uiAutomation.executeShellCommand("getprop ro.kernel.qemu")
    ).bufferedReader().use { it.readLine()?.trim() == "1" }
    check(emulator) { "Use a disposable emulator" }
    val context = i.targetContext
    val sync = MobileSync.get(context)
    val owner = 99118822L
    check(!sync.api.hasSession()) { "This test requires an emulator without credentials" }
    runBlocking { check(sync.cached().optJSONObject("user")?.optLong("id") in listOf(null, owner)) }
    fun <T> main(action: () -> T): T {
        var result: Result<T>? = null
        i.runOnMainSync { result = runCatching(action) }
        return result!!.getOrThrow()
    }
    fun await(label: String, condition: () -> Boolean) {
        repeat(150) { if (main(condition)) return; Thread.sleep(100) }
        error(label + main {
            val state=MusicSession.get(context)
            "; playing=${state.playing}, loading=${state.loading}, requested=${state.playRequested}, " +
                "error=${state.error}, failure=${state.playbackFailure?.stackTraceToString()}"
        })
    }
    fun shell(command: String) { i.uiAutomation.executeShellCommand(command).use { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).readBytes() } }
    val activity = i.startActivitySync(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    runBlocking { sync.activate(JSONObject().put("id", owner).put("username", "local-media3-qa")) }
    val music = main { MusicSession.get(context) }
    val root = File(context.filesDir, "offline-music/$owner").apply { mkdirs() }
    // A cold controller and screen-off round trip on software emulation
    // can outlast a 20-second track. Keep the real end-of-track checks
    // relative to the WAV duration rather than relying on startup speed.
    val seconds = if (phase == "network") 20 else 90
    val trackMs = seconds * 1000
    val tracks = (1..3).map { n -> JSONObject().put("id", "00000000-0000-4000-8000-00000000000$n")
        .put("title", "Media3 QA $n").put("artist", "Silent test fixture").put("duration_sec", seconds)
        .put("url", "https://unreachable.invalid/$n.wav") }
    fun wav(): ByteArray {
        val rate = 8000; val length = rate * seconds * 2
        return ByteBuffer.allocate(44 + length).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray()); putInt(36 + length); put("WAVEfmt ".toByteArray()); putInt(16)
            putShort(1); putShort(1); putInt(rate); putInt(rate * 2); putShort(2); putShort(16)
            put("data".toByteArray()); putInt(length)
        }.array()
    }
    fun activate() = runBlocking { withContext(Dispatchers.Main) { music.activate() } }
    val playerField = MusicSession::class.java.getDeclaredField("player").apply { isAccessible = true }
    val incomingField = MusicSession::class.java.getDeclaredField("incoming").apply { isAccessible = true }
    fun engine() = playerField.get(music) as? ExoPlayer
    fun incoming() = incomingField.get(music) as? ExoPlayer
    val passed = mutableListOf<String>()
    fun prepareRestore() {
        main { music.start(tracks, 1) }; await("Persistence track") { music.index == 1 && music.playing }
        main { music.pausePlayback(); music.seekPlayback(1, 4200) }
        await("Persistence seek") { !music.loading && !music.playing && music.positionMs in 4100..4300 }
        main { music.releaseController(); music.close(preserveResume = true) }
        context.stopService(Intent(context, MusicPlaybackService::class.java)); Thread.sleep(800)
        activate()
        main { check(music.index == 1 && music.elapsed in 4100..4300 && !music.playing) }
        passed += "queue survives service destruction and restores paused in the same process"
    }
    var controller: MediaController? = null
    try {
        if (phase == "network") {
            activate()
            return verifyMusicStreaming(i, music, wav())
        } else if (phase == "restore") {
            activate()
            main {
                check(music.queue.size == 3 && music.index == 1)
                check(!music.playing && !music.loading && !music.playRequested)
                check(music.elapsed in 4100..4300) { "Position after process death: ${music.elapsed}" }
                check(engine() == null) { "Restoring a queue must not create a player" }
                music.resume()
            }
            await("Restored playback did not resume") { music.playing && music.positionMs >= 4200 }
            passed += "queue/position after process death; restoration stays silent; explicit resume"
        } else {
            tracks.forEach { t ->
                File(root, "${t.getString("id")}.audio").writeBytes(wav())
                File(root, "${t.getString("id")}.json").writeText(t.toString())
            }
            activate()
            if (phase == "prepareRestore") {
                prepareRestore()
                return "PASS Media3 prepareRestore: " + passed.joinToString("; ") + "\n"
            }
            main { music.changeCrossfade(0); music.changeShuffle(false); music.setRepeatMode(Player.REPEAT_MODE_OFF); music.start(tracks, 0) }
            await("ExoPlayer did not start local audio: ${main { music.error }}") { music.playing && music.duration >= trackMs - 100 }
            val connection = main { MediaController.Builder(context, SessionToken(context,
                ComponentName(context, MusicPlaybackService::class.java))).buildAsync() }
            controller = connection.get(10, TimeUnit.SECONDS)
            val c = controller
            fun checkSystemTrack(number: Int) {
                val title = "Media3 QA $number"
                await("System media title and notification: $title") {
                    val notifications = context.getSystemService(NotificationManager::class.java).activeNotifications
                    val n = notifications.singleOrNull { it.id == MUSIC_NOTIFICATION_ID }?.notification
                        ?: return@await false
                    @Suppress("DEPRECATION")
                    val token = n.extras.getParcelable<MediaSession.Token>(Notification.EXTRA_MEDIA_SESSION)
                        ?: return@await false
                    val platform = PlatformController(context, token).metadata ?: return@await false
                    n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() == title &&
                        n.contentIntent != null && n.smallIcon.resId == R.drawable.ic_music_notification &&
                        c.mediaMetadata.displayTitle?.toString() == title &&
                        platform.getString(MediaMetadata.METADATA_KEY_TITLE) == title &&
                        platform.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE) == title &&
                        platform.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE) == "Silent test fixture"
                }
            }
            await("Controller queue/metadata") { c.mediaItemCount == 3 && c.mediaMetadata.title == "Media3 QA 1" && c.isPlaying }
            checkSystemTrack(1)
            main {
                val window=androidx.media3.common.Timeline.Window()
                check(c.currentTimeline.getWindow(1,window).durationMs == trackMs.toLong()) { "Queue duration_sec missing" }
            }
            passed += "actual ExoPlayer decoder; duration_sec metadata; branded notification icon; MediaController queue and metadata; one media notification"
            shell("input keyevent KEYCODE_HOME")
            val before = main { music.positionMs }; Thread.sleep(1400)
            main { check(music.playing && music.positionMs > before + 700) }
            checkSystemTrack(1)
            shell("input keyevent KEYCODE_SLEEP")
            val screenOff = main { music.positionMs }; Thread.sleep(1400)
            main { check(music.playing && music.positionMs > screenOff + 700) }
            shell("input keyevent KEYCODE_WAKEUP")
            passed += "background and screen-off playback"
            main { c.pause() }; await("Controller pause") { !music.playing && !music.playRequested }
            val paused = main { music.positionMs }; Thread.sleep(500); main { check(kotlin.math.abs(music.positionMs - paused) < 100) }
            main { c.seekTo(5000) }
            // A seek can update position before ExoPlayer leaves BUFFERING.
            // Exercise the same enabled state as MusicLyrics, also while paused.
            await("Controller seek before lyric jump") {
                music.positionMs in 4900..5100 && !music.loading && !music.playing &&
                    music.index == 0 && engine()?.playbackState == Player.STATE_READY
            }
            val cue=LyricCue(8200,"Припев")
            main {
                check(seekLyricLine(cue,music.duration,tracks[0].getString("id"),music.current?.optString("id"),music.loading,music::seek))
            }
            await("Seek from lyrics while paused") {
                !music.playing && !music.loading && music.positionMs in 8100..8300 &&
                    engine()?.playbackState == Player.STATE_READY
            }
            main { c.play() }; await("Controller resume") { music.playing && !music.loading && music.index == 0 }
            // Capture the actual decoder seek. A poll after buffering can miss
            // the requested position when playback has already advanced.
            val target = LyricCue(710,"Начало")
            val activeEngine = main { checkNotNull(engine()) }
            var seekPosition = -1L
            val listener = object : Player.Listener {
                override fun onPositionDiscontinuity(
                    oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int
                ) {
                    if (reason == Player.DISCONTINUITY_REASON_SEEK) seekPosition = newPosition.positionMs
                }
            }
            try {
                main {
                    activeEngine.addListener(listener)
                    check(seekLyricLine(target,music.duration,tracks[0].getString("id"),
                        music.current?.optString("id"),music.loading,music::seek))
                }
                await("No decoder seek from lyrics") { seekPosition >= 0 }
                main { check(kotlin.math.abs(seekPosition - target.ms) <= 100) { "Lyric seek landed at $seekPosition" } }
                await("Resume after lyric seek") {
                    music.index == 0 && engine() === activeEngine && music.playing && activeEngine.isPlaying &&
                        music.positionMs > seekPosition && !music.loading
                }
            } finally { main { activeEngine.removeListener(listener) } }
            passed += "lyric jump preserves pause and playback"
            main { c.seekToNext() }; await("Controller next") { music.index == 1 && music.playing }
            checkSystemTrack(2)
            main { c.seekToPrevious() }; await("Controller previous") { music.index == 0 && music.playing }
            checkSystemTrack(1)
            passed += "platform session and notification titles after Home and background skips"
            shell("input keyevent KEYCODE_MEDIA_PAUSE"); await("System media pause") { !music.playing }
            shell("input keyevent KEYCODE_MEDIA_PLAY"); await("System media play") { music.playing }
            passed += "controller seek/next/previous; system media play/pause"
            main { c.repeatMode = Player.REPEAT_MODE_ONE; c.seekTo(trackMs - 400L) }
            await("Repeat one") { music.repeat && music.positionMs < 2000 && music.playing }
            main { c.repeatMode = Player.REPEAT_MODE_OFF; music.start(tracks, 2) }
            await("Last queue item") { music.index == 2 && music.playing }
            main { c.shuffleModeEnabled = true }; await("Shuffle enabled") { music.shuffle }
            main { c.seekToNext() }; await("Shuffle must leave the last numeric index") { music.index != 2 && music.playing }
            passed += "repeat one; shuffle navigation from the last queue index"
            // Let the normal five-second preload window run. Seeking straight
            // into the fade cancels the prepared player and tests a late skip.
            val fadeSeconds = 2
            main {
                music.changeShuffle(false)
                music.changeCrossfade(fadeSeconds)
                music.start(tracks, 0, resumeMs = trackMs - fadeSeconds * 1000 - 6000)
            }
            await("Crossfade primary") { music.playing && music.index == 0 && music.duration > 0 }
            await("Standby player preparation") { music.index == 0 && incoming()?.playbackState == Player.STATE_READY }
            await("Two overlapping ExoPlayers") { engine()?.isPlaying == true && incoming()?.isPlaying == true }
            main { c.pause() }; await("Pause both crossfade engines") { engine()?.isPlaying == false && incoming()?.isPlaying == false }
            main { c.play() }; await("Crossfade promotion") { music.index == 1 && music.playing }
            checkSystemTrack(2)
            passed += "crossfade overlap; pause/resume both engines; queue promotion"
            main { c.pause() }; await("Pause before removing the task") { !music.playing && !music.playRequested }
            main { c.release(); controller = null; activity.finishAndRemoveTask() }
            val hostedField = MusicSession::class.java.getDeclaredField("hosted").apply { isAccessible = true }
            await("Service must actually be destroyed") { !hostedField.getBoolean(music) }
            i.startActivitySync(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            main { check(music.queue.size == 3 && music.index == 1 && !music.playing && engine() == null); music.resume() }
            await("Playback after service restart") { music.playing && music.index == 1 }
            passed += "service destruction keeps the visible paused queue; restart resumes playback"
            main { music.changeCrossfade(0); music.close() }
            File(root, "${tracks[0].getString("id")}.audio").writeText("invalid audio fixture")
            main { music.start(tracks, 0) }
            await("Corrupt audio should fail visibly") { music.playbackFailure != null && !music.loading && !music.playing && music.error.isNotBlank() }
            File(root, "${tracks[0].getString("id")}.audio").writeBytes(wav())
            main { music.retry() }; await("Retry after repairing source") { music.playing && music.playbackFailure == null }
            passed += "decoder failure terminates loading; successful retry"
            prepareRestore()
        }
        return "PASS Media3 $phase: " + passed.joinToString("; ") + "\n"
    } finally {
        main { controller?.release(); music.releaseController(); music.close(preserveResume = phase == "playback" || phase == "prepareRestore") }
        context.stopService(Intent(context, MusicPlaybackService::class.java))
    }
}
