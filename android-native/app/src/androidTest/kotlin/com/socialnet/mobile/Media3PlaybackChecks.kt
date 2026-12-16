package com.socialnet.mobile

import android.app.Instrumentation
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.os.Build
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
    check(Build.FINGERPRINT.contains("generic") || Build.MODEL.contains("Emulator")) { "Use a disposable emulator" }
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
        error(label)
    }
    fun shell(command: String) { i.uiAutomation.executeShellCommand(command).use { android.os.ParcelFileDescriptor.AutoCloseInputStream(it).readBytes() } }
    val activity = i.startActivitySync(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    runBlocking { sync.activate(JSONObject().put("id", owner).put("username", "local-media3-qa")) }
    val music = main { MusicSession.get(context) }
    val root = File(context.filesDir, "offline-music/$owner").apply { mkdirs() }
    val tracks = (1..3).map { n -> JSONObject().put("id", "00000000-0000-4000-8000-00000000000$n")
        .put("title", "Media3 QA $n").put("artist", "Silent test fixture").put("duration_sec", 20)
        .put("url", "https://unreachable.invalid/$n.wav") }
    fun wav(): ByteArray {
        val rate = 8000; val length = rate * 20 * 2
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
            main { music.changeCrossfade(0); music.changeShuffle(false); music.setRepeatMode(Player.REPEAT_MODE_OFF); music.start(tracks, 0) }
            await("ExoPlayer did not start local audio: ${main { music.error }}") { music.playing && music.duration >= 19900 }
            val connection = main { MediaController.Builder(context, SessionToken(context,
                ComponentName(context, MusicPlaybackService::class.java))).buildAsync() }
            controller = connection.get(10, TimeUnit.SECONDS)
            val c = controller
            await("Controller queue/metadata") { c.mediaItemCount == 3 && c.mediaMetadata.title == "Media3 QA 1" && c.isPlaying }
            await("One notification expected") { context.getSystemService(NotificationManager::class.java).activeNotifications.count { it.id == 2301 } == 1 }
            main {
                val window=androidx.media3.common.Timeline.Window()
                check(c.currentTimeline.getWindow(1,window).durationMs==20000L) { "Queue duration_sec missing" }
                val n=context.getSystemService(NotificationManager::class.java).activeNotifications.single { it.id==2301 }.notification
                check(n.smallIcon.resId==R.drawable.ic_music_notification)
            }
            passed += "actual ExoPlayer decoder; duration_sec metadata; branded notification icon; MediaController queue and metadata; one media notification"
            shell("input keyevent KEYCODE_HOME")
            val before = main { music.positionMs }; Thread.sleep(1400)
            main { check(music.playing && music.positionMs > before + 700) }
            shell("input keyevent KEYCODE_SLEEP")
            val screenOff = main { music.positionMs }; Thread.sleep(1400)
            main { check(music.playing && music.positionMs > screenOff + 700) }
            shell("input keyevent KEYCODE_WAKEUP")
            passed += "background and screen-off playback"
            main { c.pause() }; await("Controller pause") { !music.playing && !music.playRequested }
            val paused = main { music.positionMs }; Thread.sleep(500); main { check(kotlin.math.abs(music.positionMs - paused) < 100) }
            main { c.seekTo(5000) }; await("Controller seek") { music.positionMs in 4900..5100 }
            val cue=LyricCue(8200,"Припев")
            main {
                check(seekLyricLine(cue,music.duration,tracks[0].getString("id"),music.current?.optString("id"),music.loading,music::seek))
            }
            await("Seek from lyrics while paused") { !music.playing && music.positionMs in 8100..8300 }
            main { c.play() }; await("Controller resume") { music.playing }
            main {
                check(seekLyricLine(LyricCue(710,"Начало"),music.duration,tracks[0].getString("id"),music.current?.optString("id"),music.loading,music::seek))
            }
            await("Seek from lyrics during playback") { music.playing && music.positionMs in 600..2600 }
            passed += "lyric jump preserves pause and playback"
            main { c.seekToNext() }; await("Controller next") { music.index == 1 && music.playing }
            main { c.seekToPrevious() }; await("Controller previous") { music.index == 0 && music.playing }
            shell("input keyevent KEYCODE_MEDIA_PAUSE"); await("System media pause") { !music.playing }
            shell("input keyevent KEYCODE_MEDIA_PLAY"); await("System media play") { music.playing }
            passed += "controller seek/next/previous; system media play/pause"
            main { c.repeatMode = Player.REPEAT_MODE_ONE; c.seekTo(19600) }
            await("Repeat one") { music.repeat && music.positionMs < 2000 && music.playing }
            main { c.repeatMode = Player.REPEAT_MODE_OFF; music.start(tracks, 2) }
            await("Last queue item") { music.index == 2 && music.playing }
            main { c.shuffleModeEnabled = true }; await("Shuffle enabled") { music.shuffle }
            main { c.seekToNext() }; await("Shuffle must leave the last numeric index") { music.index != 2 && music.playing }
            passed += "repeat one; shuffle navigation from the last queue index"
            main { music.changeShuffle(false); music.changeCrossfade(2); music.start(tracks, 0) }
            await("Crossfade primary") { music.playing && music.duration > 0 }
            main { music.seek(18500) }
            await("Two overlapping ExoPlayers") { engine()?.isPlaying == true && incoming()?.isPlaying == true }
            main { c.pause() }; await("Pause both crossfade engines") { engine()?.isPlaying == false && incoming()?.isPlaying == false }
            main { c.play() }; await("Crossfade promotion") { music.index == 1 && music.playing }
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
            main { music.start(tracks, 1) }; await("Persistence track") { music.index == 1 && music.playing }
            main { music.pausePlayback(); music.seekPlayback(1, 4200) }
            await("Persistence seek") { music.positionMs in 4100..4300 }
            main { music.releaseController(); music.close(preserveResume = true) }
            context.stopService(Intent(context, MusicPlaybackService::class.java)); Thread.sleep(800)
            activate()
            main { check(music.index == 1 && music.elapsed in 4100..4300 && !music.playing) }
            passed += "queue survives service destruction and restores paused in the same process"
        }
        return "PASS Media3 $phase: " + passed.joinToString("; ") + "\n"
    } finally {
        main { controller?.release(); music.releaseController(); music.close(preserveResume = phase == "playback") }
        context.stopService(Intent(context, MusicPlaybackService::class.java))
    }
}
