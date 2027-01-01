package com.socialnet.mobile

import androidx.compose.ui.platform.LocalContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.PlaybackException
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ClipPlayback(api: SocialnetApi, video: JSONObject, postId: Long, active: Boolean, preload: Boolean, muted: Boolean,
                          suspended: Boolean, onViewed: (String) -> Unit, onDoubleTap: () -> Unit,
                          storyProgress: ((Float) -> Unit)? = null, storyEnd: (() -> Unit)? = null) {
    val storyMode = storyEnd != null
    val finished by rememberUpdatedState(storyEnd)
    val reportProgress by rememberUpdatedState(storyProgress)
    val owner = LocalLifecycleOwner.current
    val url = video.optString("mp4_url").takeUnless { it.isBlank() || it == "null" }
        ?: video.optString("hls_url").takeUnless { it.isBlank() || it == "null" }.orEmpty()
    val context = LocalContext.current
    var player by remember(url) { mutableStateOf<ExoPlayer?>(null) }
    var headers by remember(url) { mutableStateOf<Map<String, String>?>(null) }
    var error by remember(url) { mutableStateOf("") }
    var playing by remember(url) { mutableStateOf(false) }
    var paused by remember(url) { mutableStateOf(false) }
    var ready by remember(url) { mutableStateOf(false) }
    var firstFrame by remember(url) { mutableStateOf(false) }
    var buffering by remember(url) { mutableStateOf(false) }
    var position by remember(url) { mutableIntStateOf(0) }
    var duration by remember(url) { mutableIntStateOf(video.optInt("duration_sec") * 1000) }
    var retry by remember(url) { mutableIntStateOf(0) }
    var scrubbing by remember(url) { mutableStateOf(false) }
    var target by remember(url) { mutableFloatStateOf(0f) }
    var foreground by remember(owner) { mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
    val shouldPlay = active && foreground && !paused && !suspended
    val likeNow by rememberUpdatedState(onDoubleTap)
    // Compose keeps the same keyed page alive when it becomes the current clip.
    val prepare = foreground && (active || preload)

    LaunchedEffect(url, prepare, retry) {
        if (prepare && headers == null) {
            try {
                if (url.isBlank()) error = "Клип ещё обрабатывается"
                else headers = api.mediaHeaders(url)
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { error = "Не удалось загрузить клип" }
        }
    }
    LaunchedEffect(active) { if (!active) { player?.pause(); playing = false; paused = false } }
    LaunchedEffect(shouldPlay, ready, player, muted) {
        if (!shouldPlay) playing = false
        if (ready) {
            if (shouldPlay) {
                player?.let {
                    if (!storyMode || !muted) MusicSession.get(context).pause()
                    it.play()
                }
            } else player?.pause()
        }
    }
    LaunchedEffect(muted, active, player) { player?.volume = if (!active || muted) 0f else 1f }
    val videoId = video.optString("id")
    val rendered = shouldPlay && ready && firstFrame && playing && !buffering && !scrubbing
    LaunchedEffect(videoId, rendered) {
        // Server counts the video view separately from studio retention metrics.
        if (rendered) onViewed(videoId)
    }
    val captions = rememberVideoCaptions(api, videoId, active && foreground)
    val coverage = remember(postId, videoId) { ClipCoverage() }
    var milestone by remember(postId, videoId) { mutableIntStateOf(0) }
    LaunchedEffect(api, postId, videoId, milestone) {
        if (milestone > 0 && postId > 0 && videoId.isNotBlank()) {
            try {
                api.request("/studio", JSONObject().put("action", "progress")
                    .put("post_id", postId).put("video_id", videoId).put("percent", milestone)
                    .put("played_seconds", JSONArray(coverage.playedSeconds())))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Analytics must not interrupt playback. A later milestone includes this one.
            }
        }
    }
    LaunchedEffect(shouldPlay, ready, coverage) {
        coverage.interrupt()
        while (shouldPlay && ready) {
            player?.let { position = it.currentPosition.coerceAtLeast(0L).toInt(); playing = it.isPlaying }
            if (storyMode && duration > 0) reportProgress?.invoke((position.toFloat() / duration).coerceIn(0f, 1f))
            if (!storyMode && playing && shouldPlay && !scrubbing && !buffering && firstFrame) {
                val next = coverage.sample(position, duration)
                if (next != 0) milestone = next
            } else coverage.interrupt()
            delay(if (duration in 1..5000) 40L else 200L)
        }
    }
    DisposableEffect(owner, url) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) { foreground = false; player?.pause(); playing = false }
            if (event == Lifecycle.Event.ON_RESUME) foreground = true
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    val gestures = if (!storyMode && active && ready && !suspended) Modifier
        .semantics {
            onClick(label = if (paused) "Воспроизвести клип" else "Пауза клипа") { paused = !paused; true }
        }
        .pointerInput(url) {
            detectTapGestures(onTap = { paused = !paused }, onDoubleTap = { likeNow() })
        } else Modifier
    Box(Modifier.fillMaxSize().background(Color.Black).then(gestures), contentAlignment = Alignment.Center) {
        if (prepare && headers != null && error.isBlank()) key(url, retry) {
            AndroidView(factory = { ctx ->
                val origin = BuildConfig.SERVER_URL.toHttpUrl()
                val auth = headers.orEmpty()
                val http = api.networkClient().newBuilder().addInterceptor { chain ->
                    val dest = chain.request().url
                    if (dest.scheme != origin.scheme || dest.host != origin.host || dest.port != origin.port)
                        throw java.io.IOException("Unexpected media host")
                    val request = chain.request().newBuilder()
                    auth.forEach { (k, v) -> request.header(k, v) }
                    chain.proceed(request.build())
                }.build()
                val source = DefaultMediaSourceFactory(OkHttpDataSource.Factory(http))
                val control = DefaultLoadControl.Builder().setBufferDurationsMs(1200, 4500, 350, 900).build()
                val engine = ExoPlayer.Builder(ctx).setMediaSourceFactory(source).setLoadControl(control).build()
                player = engine
                ready = false
                firstFrame = false
                engine.volume = 0f
                engine.repeatMode = if (storyMode) Player.REPEAT_MODE_OFF else Player.REPEAT_MODE_ONE
                engine.addListener(object : Player.Listener {
                    override fun onRenderedFirstFrame() { if (player === engine) firstFrame = true }
                    override fun onPlaybackStateChanged(state: Int) {
                        if (player !== engine) return
                        if (state == Player.STATE_ENDED && storyMode) {
                            finished?.invoke()
                            return
                        }
                        buffering = state == Player.STATE_BUFFERING
                        if (state == Player.STATE_READY) {
                            if (engine.duration > 0) duration = engine.duration.toInt()
                            ready = true
                        }
                    }
                    override fun onPlayerError(cause: PlaybackException) {
                        if (player === engine) { error = "Не удалось воспроизвести клип"; playing = false }
                    }
                })
                PlayerView(ctx).apply {
                    useController = false
                    resizeMode = if (storyMode) AspectRatioFrameLayout.RESIZE_MODE_FIT else AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                    this.player = engine
                    isClickable = false
                    engine.setMediaItem(MediaItem.fromUri(BuildConfig.SERVER_URL.trimEnd('/') + api.mediaPath(url)), position.toLong())
                    engine.prepare()
                }
            }, onRelease = { view ->
                val old = view.player
                view.player = null
                if (old === player) { player = null; ready = false; firstFrame = false; playing = false }
                old?.release()
            }, modifier = Modifier.fillMaxSize())
        }
        if (!firstFrame) RemoteArtwork(api, video.optString("poster_url"), Modifier.fillMaxSize())
        if (error.isNotBlank()) Column(Modifier.padding(horizontal = 32.dp)
            .background(Color.Black.copy(alpha = .72f), RoundedCornerShape(20.dp)).padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(error, color = Color.White, style = MaterialTheme.typography.bodyMedium)
            TextButton(onClick = { headers = null; error = ""; paused = false; retry++ }) { Text("Повторить", color = Color.White) }
        } else if (active && (!ready || buffering)) CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(32.dp))
        else if (active && paused) IconButton(onClick = { paused = false }, modifier = Modifier.size(60.dp)
            .background(Color.Black.copy(alpha = .35f), CircleShape).border(1.dp, Color.White.copy(alpha = .2f), CircleShape)) {
            Icon(Icons.Default.PlayArrow, "Воспроизвести клип", Modifier.size(36.dp), tint = Color.White)
        }
        if (active && ready && captions.cues.isNotEmpty()) {
            CaptionOverlay(captions, position, Modifier.align(Alignment.BottomCenter)
                .padding(start = 14.dp, end = 68.dp, bottom = 212.dp))
            IconButton(onClick = { captions.toggle(!captions.enabled) }, modifier = Modifier.align(Alignment.TopEnd)
                .padding(top = 66.dp, end = 138.dp).background(Color.Black.copy(alpha = .3f), CircleShape)) {
                Icon(if (captions.enabled) Icons.Default.ClosedCaption else Icons.Default.ClosedCaptionOff,
                    if (captions.enabled) "Скрыть субтитры" else "Показать субтитры", tint = Color.White)
            }
        }
        if (active && !storyMode) {
            val targetMedia = remember(url, video) {
                tvMedia(BuildConfig.SERVER_URL, url, video.optString("title"))?.takeUnless { it.music }
            }
            TvButton(targetMedia, Modifier.align(Alignment.TopEnd).padding(top = 66.dp, end = 84.dp)
                .background(Color.Black.copy(alpha = .3f), CircleShape),
                position = { tvStart(position.toLong(), duration.toLong()) },
                pause = { paused = true; player?.pause() },
                resume = { ms -> coverage.interrupt(); player?.seekTo(ms.toLong()); paused = false })
        }
        if (!storyMode && active && ready && duration > 0) Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .4f))))
            .padding(horizontal = 6.dp)) {
            if (scrubbing || paused) Text(playerTime(if (scrubbing) target.toInt() else position) + " / " + playerTime(duration),
                Modifier.align(Alignment.End).background(Color.Black.copy(alpha = .4f), RoundedCornerShape(6.dp)).padding(horizontal = 6.dp, vertical = 3.dp),
                color = Color.White, style = MaterialTheme.typography.labelSmall)
            Slider(value = (if (scrubbing) target else position.toFloat()).coerceIn(0f, duration.toFloat()),
                onValueChange = { target = it; scrubbing = true },
                onValueChangeFinished = { coverage.interrupt(); player?.seekTo(target.toLong()); position = target.toInt(); scrubbing = false },
                valueRange = 0f..duration.toFloat(), modifier = Modifier.fillMaxWidth().height(32.dp)
                    .semantics { contentDescription = "Позиция в клипе" },
                thumb = { Box(Modifier.size(if (scrubbing) 16.dp else 10.dp).background(ClipAccent, CircleShape)) },
                track = { state ->
                    Box(Modifier.fillMaxWidth().height(if (scrubbing) 5.dp else 3.dp).background(Color.White.copy(alpha = .3f), CircleShape)) {
                        Box(Modifier.fillMaxWidth((state.value / duration).coerceIn(0f, 1f)).fillMaxHeight().background(ClipAccent, CircleShape))
                    }
                })
        }
    }
}
