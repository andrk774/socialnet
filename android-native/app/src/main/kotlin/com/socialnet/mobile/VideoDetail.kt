package com.socialnet.mobile

import android.content.Intent
import android.media.MediaPlayer
import android.net.Uri
import android.widget.VideoView
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun VideoViewer(
    api: SocialnetApi, video: JSONObject, initialPosition: Int = 0,
    initialExpanded: Boolean, pip: Boolean, pipSupported: Boolean, enterPip: (Float) -> Unit,
    onPosition: (Int) -> Unit = {}, onClose: () -> Unit,
) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    var visible by remember { mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) }
    val url = video.optString("mp4_url").takeUnless { it.isBlank() || it == "null" }
        ?: video.optString("hls_url").takeUnless { it.isBlank() || it == "null" }.orEmpty()
    var player by remember(url) { mutableStateOf<VideoView?>(null) }
    var media by remember(url) { mutableStateOf<MediaPlayer?>(null) }
    var prepared by remember(url) { mutableStateOf(false) }
    var offline by remember(api, video) { mutableStateOf<OfflineVideo?>(null) }
    var local by remember(api, video) { mutableStateOf<java.io.File?>(null) }
    val captions = rememberVideoCaptions(api, video.optString("id"), visible && prepared && local == null)
    var playing by remember(url) { mutableStateOf(false) }
    var buffering by remember(url) { mutableStateOf(true) }
    var muted by remember(url) { mutableStateOf(false) }
    var position by remember(url) { mutableIntStateOf(initialPosition) }
    var duration by remember(url) { mutableIntStateOf(video.optInt("duration_sec") * 1000) }
    var ratio by remember(url) { mutableFloatStateOf(16f / 9f) }
    var error by remember(url) { mutableStateOf("") }
    var sheet by remember { mutableStateOf(false) }
    var expanded by remember { mutableStateOf(initialExpanded) }
    var speed by remember(url) { mutableFloatStateOf(1f) }
    var retry by remember(url) { mutableIntStateOf(0) }
    var headers by remember(url) { mutableStateOf<Map<String, String>?>(null) }
    val latestPosition by rememberUpdatedState(position)
    val savePosition by rememberUpdatedState(onPosition)
    val latestMuted by rememberUpdatedState(muted)
    val latestSpeed by rememberUpdatedState(speed)

    LaunchedEffect(url, retry) {
        try {
            if (url.isBlank()) { error = "Видео ещё не готово к просмотру"; buffering = false }
            else {
                offline = OfflineVideo.open(context, api)
                local = offline?.file(video.optString("id"))
                headers = if (local != null) emptyMap() else api.mediaHeaders(url)
            }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { error = "Видео недоступно. Проверьте соединение."; buffering = false }
    }
    LaunchedEffect(prepared, player) {
        while (prepared) {
            player?.let { position = it.currentPosition; playing = it.isPlaying; savePosition(position) }
            delay(250)
        }
    }
    DisposableEffect(owner, url) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_START) visible = true
            if (event == Lifecycle.Event.ON_STOP) { visible = false; player?.pause(); playing = false }
        }
        owner.lifecycle.addObserver(observer)
        onDispose {
            savePosition(latestPosition)
            owner.lifecycle.removeObserver(observer)
            player?.stopPlayback()
        }
    }
    fun close() { player?.pause(); onPosition(position); onClose() }
    fun toggle() {
        if (playing) player?.pause() else {
            if (duration > 0 && position >= duration - 250) { player?.seekTo(0); position = 0 }
            player?.start()
        }
        playing = !playing
    }
    fun share() {
        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_TEXT, BuildConfig.SERVER_URL.trimEnd('/') + api.mediaPath(url)), "Поделиться видео"))
    }
    key(url) {
        BackHandler { if (expanded && !initialExpanded) expanded = false else close() }
        Surface(Modifier.fillMaxSize(), color = Color(0xFF0D0F13), contentColor = Color.White) {
            Column(if (pip) Modifier.fillMaxSize() else Modifier.fillMaxSize().systemBarsPadding()) {
                if (!pip) Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { close() }) { Icon(Icons.Default.ArrowBack, "Назад к видео") }
                    Text(video.optString("title").ifBlank { "Видео" }, Modifier.weight(1f).padding(horizontal = 8.dp),
                        style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val target = remember(url, video) {
                        tvMedia(BuildConfig.SERVER_URL, url, video.optString("title"))?.takeUnless { it.music }
                    }
                    TvButton(target, position = { tvStart(position.toLong(), duration.toLong()) },
                        pause = { player?.pause(); playing = false },
                        resume = { ms -> player?.seekTo(ms); player?.start(); playing = true })
                    if (pipSupported) IconButton(enabled = prepared && !buffering && playing, onClick = { enterPip(ratio) }) {
                        Icon(Icons.Default.PictureInPictureAlt, "Картинка в картинке")
                    }
                    IconButton(onClick = { sheet = true }) { Icon(Icons.Default.MoreHoriz, "Параметры видео") }
                }
                Box(
                    (if (expanded || pip) Modifier.weight(1f).fillMaxWidth() else Modifier.padding(horizontal = 12.dp)
                        .fillMaxWidth().aspectRatio(ratio.coerceIn(.8f, 1.9f)))
                        .clip(RoundedCornerShape(if (expanded || pip) 0.dp else 20.dp)).background(Color.Black),
                    contentAlignment = Alignment.Center,
                ) {
                    if (headers != null && error.isBlank()) key(url, retry) {
                        AndroidView(factory = { c ->
                            VideoView(c).also { view ->
                                player = view
                                view.setOnPreparedListener { mp ->
                                    media = mp; duration = view.duration; prepared = true; buffering = false
                                    if (mp.videoWidth > 0 && mp.videoHeight > 0) ratio = mp.videoWidth.toFloat() / mp.videoHeight
                                    mp.setVolume(if (latestMuted) 0f else 1f, if (latestMuted) 0f else 1f)
                                    if (latestSpeed != 1f) runCatching { mp.playbackParams = mp.playbackParams.setSpeed(latestSpeed) }
                                    view.seekTo(latestPosition.coerceIn(0, duration.coerceAtLeast(0)))
                                    if (visible) { MusicSession.get(c).pause(); view.start(); playing = true }
                                }
                                view.setOnInfoListener { _, what, _ ->
                                    if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) buffering = true
                                    if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END || what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) buffering = false
                                    false
                                }
                                view.setOnCompletionListener { playing = false; buffering = false }
                                view.setOnErrorListener { _, _, _ ->
                                    prepared = false; playing = false; buffering = false
                                    error = "Не удалось воспроизвести видео"; true
                                }
                                val saved = local
                                if (saved != null) view.setVideoURI(Uri.fromFile(saved))
                                else view.setVideoURI(Uri.parse(BuildConfig.SERVER_URL.trimEnd('/') + api.mediaPath(url)), headers)
                            }
                        }, modifier = Modifier.fillMaxSize())
                    }
                    if (!prepared && headers != null && local == null) RemoteArtwork(api, video.optString("poster_url"), Modifier.fillMaxSize(), fit = true)
                    if (prepared) CaptionOverlay(captions, position, Modifier.align(Alignment.BottomCenter)
                        .padding(horizontal = 8.dp).padding(bottom = if (pip) 4.dp else 74.dp), compact = pip)
                    if (error.isBlank() && !pip) VideoPlayerChrome(
                        playing, prepared, buffering, position, duration, muted, expanded,
                        onToggle = { toggle() },
                        onMute = { muted = !muted; media?.setVolume(if (muted) 0f else 1f, if (muted) 0f else 1f) },
                        onSeek = { player?.seekTo(it); position = it }, onExpand = { expanded = !expanded },
                        onSettings = { sheet = true },
                    ) else if (error.isNotBlank()) Column(Modifier.padding(24.dp).background(Color.Black.copy(alpha = .75f), RoundedCornerShape(16.dp))
                        .padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.Default.Refresh, null, Modifier.size(32.dp))
                        Text(error, Modifier.padding(vertical = 12.dp), style = MaterialTheme.typography.bodyMedium)
                        TextButton(onClick = { player?.stopPlayback(); player = null; media = null; headers = null; prepared = false; buffering = true; error = ""; retry++ }) { Text("Повторить") }
                    }
                }
                if (!expanded && !pip) Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(20.dp)) {
                    Text(video.optString("title").ifBlank { "Видео" }, style = MaterialTheme.typography.headlineSmall)
                    val date = video.optString("created_at").takeUnless { it == "null" }.orEmpty().take(10)
                    if (date.isNotBlank()) Text(date, Modifier.padding(top = 6.dp), color = Color(0xFF989FAA), style = MaterialTheme.typography.bodySmall)
                    Row(Modifier.padding(top = 20.dp, bottom = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(36.dp).background(Color(0xFF252B35), CircleShape), contentAlignment = Alignment.Center) {
                            Icon(Icons.Default.PlayArrow, null, tint = Color(0xFF91BFFF), modifier = Modifier.size(20.dp))
                        }
                        Text(video.optString("author").ifBlank { "Видео SocialNet" }, Modifier.weight(1f).padding(start = 12.dp), style = MaterialTheme.typography.titleSmall)
                        IconButton(onClick = { share() }) { Icon(Icons.Default.Share, "Поделиться видео") }
                    }
                    offline?.let { OfflineVideoAction(it, video, local != null, removed = ::close) }
                    val description = video.optString("description").takeUnless { it == "null" }.orEmpty()
                    if (description.isNotBlank()) Text(description, color = Color(0xFFCCD0D6), style = MaterialTheme.typography.bodyMedium)
                    HorizontalDivider(Modifier.padding(vertical = 16.dp), color = Color.White.copy(alpha = .08f))
                    TextButton(onClick = { sheet = true }, contentPadding = PaddingValues(0.dp)) {
                        Icon(Icons.Default.Speed, null, Modifier.size(20.dp)); Spacer(Modifier.width(8.dp)); Text("Скорость · ${speed}×")
                    }
                }
            }
        }
    }
    if (sheet && !pip) ModalBottomSheet(onDismissRequest = { sheet = false }, containerColor = Color(0xFF1B2028), contentColor = Color.White) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)) {
            CaptionSettings(captions)
            Spacer(Modifier.height(12.dp))
            Text("Скорость воспроизведения", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(16.dp))
            listOf(.5f, .75f, 1f, 1.25f, 1.5f, 2f).chunked(3).forEach { rates ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    rates.forEach { rate ->
                        FilterChip(selected = speed == rate, enabled = prepared, modifier = Modifier.weight(1f),
                            onClick = {
                                val wasPlaying = playing
                                runCatching {
                                    media?.let { it.playbackParams = it.playbackParams.setSpeed(rate) }
                                    speed = rate
                                    if (!wasPlaying) player?.pause()
                                    sheet = false
                                }.onFailure { error = "Эта скорость недоступна" }
                            }, label = { Text("${rate}×") })
                    }
                }
            }
            TextButton(onClick = { share() }) { Icon(Icons.Default.Share, null); Spacer(Modifier.width(8.dp)); Text("Поделиться видео") }
            Spacer(Modifier.height(24.dp))
        }
    }
}
