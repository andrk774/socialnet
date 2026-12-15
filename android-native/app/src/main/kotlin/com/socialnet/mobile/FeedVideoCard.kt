package com.socialnet.mobile

import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.widget.VideoView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONObject

/** An inline player: posters are visible immediately; only the visible post autoplays, muted. */
@Composable
fun FeedVideoCard(api: SocialnetApi, video: JSONObject, active: Boolean, onActivate: () -> Unit) {
    val context = LocalContext.current
    val url = video.optString("mp4_url").takeUnless { it.isBlank() || it == "null" }
        ?: video.optString("hls_url").takeUnless { it.isBlank() || it == "null" }.orEmpty()
    val owner = LocalLifecycleOwner.current
    var player by remember(url) { mutableStateOf<VideoView?>(null) }
    var media by remember(url) { mutableStateOf<MediaPlayer?>(null) }
    var headers by remember(url) { mutableStateOf<Map<String, String>?>(null) }
    var prepared by remember(url) { mutableStateOf(false) }
    var paused by remember(url) { mutableStateOf(false) }
    var muted by remember(url) { mutableStateOf(true) }
    var expanded by remember(url) { mutableStateOf(false) }
    var foreground by remember { mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) }
    var error by remember(url) { mutableStateOf("") }
    var retry by remember(url) { mutableIntStateOf(0) }
    var position by remember(url) { mutableIntStateOf(0) }
    var duration by remember(url) { mutableIntStateOf(video.optInt("duration_sec") * 1000) }
    var ratio by remember(url) { mutableFloatStateOf(16f / 9f) }
    var playing by remember(url) { mutableStateOf(false) }
    var buffering by remember(url) { mutableStateOf(false) }
    val shouldPlay = active && !paused && foreground && !expanded
    val captions = rememberVideoCaptions(api, video.optString("id"), active && foreground && prepared && !expanded)
    val latestPlay by rememberUpdatedState(shouldPlay)
    val latestMuted by rememberUpdatedState(muted)

    DisposableEffect(owner, url) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) { foreground = false; player?.pause() }
            if (event == Lifecycle.Event.ON_START) foreground = true
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer); player?.stopPlayback(); player = null; media = null }
    }
    LaunchedEffect(url, active, retry) {
        if (active && headers == null && url.isNotBlank()) {
            try { headers = api.mediaHeaders(url); error = "" }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { error = "Видео недоступно. Повторите загрузку." }
        }
    }
    LaunchedEffect(shouldPlay, prepared) {
        if (prepared) { if (shouldPlay) player?.start() else player?.pause() }
    }
    LaunchedEffect(player, prepared) {
        while (prepared) {
            player?.let { position = it.currentPosition; playing = it.isPlaying }
            delay(250)
        }
    }
    fun toggle() {
        paused = playing
        if (!playing) {
            if (duration > 0 && position >= duration - 250) { player?.seekTo(0); position = 0 }
            onActivate()
        }
    }
    Box(Modifier.padding(horizontal = 8.dp).fillMaxWidth().aspectRatio(ratio.coerceIn(.8f, 1.9f)).clip(RoundedCornerShape(16.dp)).background(Color.Black)) {
        if (headers != null && error.isBlank()) key(url, retry) {
            AndroidView(factory = { ctx ->
                VideoView(ctx).also { view ->
                    player = view
                    // A silent preview must not stop music playing in this or another app.
                    view.setAudioFocusRequest(AudioManager.AUDIOFOCUS_NONE)
                    view.setOnPreparedListener { mp ->
                        media = mp; mp.setVolume(if (latestMuted) 0f else 1f, if (latestMuted) 0f else 1f)
                        duration = view.duration; prepared = true; buffering = false
                        if (mp.videoWidth > 0 && mp.videoHeight > 0) ratio = mp.videoWidth.toFloat() / mp.videoHeight
                        if (latestPlay) view.start()
                    }
                    view.setOnInfoListener { _, what, _ ->
                        if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) buffering = true
                        if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END || what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) buffering = false
                        false
                    }
                    view.setOnCompletionListener { paused = true; playing = false }
                    view.setOnErrorListener { _, _, _ -> prepared = false; playing = false; error = "Не удалось воспроизвести видео"; true }
                    view.setVideoURI(Uri.parse(BuildConfig.SERVER_URL.trimEnd('/') + api.mediaPath(url)), headers)
                }
            }, modifier = Modifier.fillMaxSize())
        }
        if (!prepared) RemoteArtwork(api, video.optString("poster_url"), Modifier.fillMaxSize(), fit = true)
        if (active && prepared && !expanded) CaptionOverlay(captions, position, Modifier.align(Alignment.BottomCenter)
            .padding(horizontal = 8.dp).padding(bottom = 74.dp))
        if (error.isBlank()) VideoPlayerChrome(
            playing = playing, prepared = prepared, buffering = active && (!prepared || buffering),
            position = position, duration = duration, muted = muted,
            onToggle = { toggle() },
            onMute = { muted = !muted; if (!muted) MusicSession.get(context).pause(); media?.setVolume(if (muted) 0f else 1f, if (muted) 0f else 1f) },
            onSeek = { player?.seekTo(it); position = it },
            onExpand = { player?.pause(); expanded = true },
        )
        if (active && prepared && !expanded && captions.cues.isNotEmpty()) {
            IconButton(onClick = { captions.toggle(!captions.enabled) }, modifier = Modifier.align(Alignment.TopEnd)
                .background(Color.Black.copy(alpha = .4f), RoundedCornerShape(16.dp))) {
                Icon(if (captions.enabled) Icons.Default.ClosedCaption else Icons.Default.ClosedCaptionOff,
                    if (captions.enabled) "Скрыть субтитры" else "Показать субтитры", tint = Color.White)
            }
        }
        if (error.isNotBlank()) Column(Modifier.align(Alignment.Center).background(Color.Black.copy(alpha = .75f)).padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(error, color = Color.White)
            TextButton(onClick = { headers = null; prepared = false; error = ""; retry++; onActivate() }) { Text("Повторить") }
        }
    }
    if (expanded) VideoDetail(api, video, initialPosition = position, initialExpanded = true, onPosition = { position = it; player?.seekTo(it) }, onClose = { expanded = false })
}
