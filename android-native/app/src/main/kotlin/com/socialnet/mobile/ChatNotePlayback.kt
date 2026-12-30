package com.socialnet.mobile

import android.content.Context
import android.graphics.Matrix
import android.net.Uri
import android.view.TextureView
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.*
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import kotlinx.coroutines.*
import java.io.File

private fun noteClock(ms: Long) = "${ms / 60000}:${(ms / 1000 % 60).toString().padStart(2, '0')}"

/** The same player handles received notes and the local attachment preview. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
internal fun ChatMediaPreview(api: SocialnetApi?, url: String, video: Boolean) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val colors = chatColors()
    var player by remember(api, url) { mutableStateOf<ExoPlayer?>(null) }
    var texture by remember(url) { mutableStateOf<TextureView?>(null) }
    var playing by remember(url) { mutableStateOf(false) }
    var busy by remember(url) { mutableStateOf(false) }
    var error by remember(url) { mutableStateOf("") }
    var position by remember(url) { mutableLongStateOf(0) }
    var duration by remember(url) { mutableLongStateOf(0) }
    var aspect by remember(url) { mutableFloatStateOf(1f) }
    var levels by remember(url) { mutableStateOf(emptyList<Float>()) }
    var local by remember(url) { mutableStateOf<File?>(null) }
    var preparation by remember(url) { mutableStateOf<Job?>(null) }
    fun crop() {
        val view = texture ?: return
        if (view.width == 0 || view.height == 0) return
        val relative = aspect / (view.width.toFloat() / view.height)
        view.setTransform(Matrix().apply { setScale(maxOf(1f, relative), maxOf(1f, 1f / relative), view.width / 2f, view.height / 2f) })
    }
    fun toggle() {
        player?.let { p ->
            if (p.isPlaying) p.pause() else { if (p.playbackState == Player.STATE_ENDED) p.seekTo(0); p.play() }
            return
        }
        if (busy) return
        busy = true; error = ""
        preparation = scope.launch {
            try {
                val headers = api?.mediaHeaders(url) ?: emptyMap()
                val target = if (api != null) BuildConfig.SERVER_URL.trimEnd('/') + api.mediaPath(url) else url
                val factory = if (api == null) DefaultDataSource.Factory(context) else {
                    val client = api.networkClient().newBuilder().apply {
                        interceptors().add(0, okhttp3.Interceptor { chain ->
                            try { api.mediaPath(chain.request().url.toString()) }
                            catch (e: IllegalArgumentException) { throw java.io.IOException("Недопустимый адрес вложения", e) }
                            chain.proceed(chain.request())
                        })
                    }.build()
                    DefaultDataSource.Factory(context, OkHttpDataSource.Factory(client).setDefaultRequestProperties(headers))
                }
                val audioUri = if (!video && api != null) {
                    // Voice notes fit the API's bounded download; no waveform is invented.
                    val bytes = api.download(url)
                    val saved = File.createTempFile("note-playback-", ".audio", context.cacheDir)
                    local = saved
                    withContext(Dispatchers.IO) { saved.writeBytes(bytes) }
                    Uri.fromFile(saved)
                } else Uri.parse(target)
                currentCoroutineContext().ensureActive()
                val p = ExoPlayer.Builder(context).setMediaSourceFactory(DefaultMediaSourceFactory(factory)).build()
                player = p
                p.setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(), true)
                p.setHandleAudioBecomingNoisy(true)
                p.addListener(object : Player.Listener {
                    override fun onIsPlayingChanged(isPlaying: Boolean) { playing = isPlaying }
                    override fun onPlaybackStateChanged(state: Int) {
                        busy = state == Player.STATE_BUFFERING
                        if (p.duration > 0) duration = p.duration
                        if (state == Player.STATE_ENDED) position = duration
                    }
                    override fun onVideoSizeChanged(size: VideoSize) {
                        aspect = size.width.toFloat() * size.pixelWidthHeightRatio / size.height.coerceAtLeast(1); crop()
                    }
                    override fun onPlayerError(failure: PlaybackException) {
                        error = "Не удалось воспроизвести сообщение. Нажмите для повтора."
                        busy = false; playing = false; p.release(); player = null; local?.delete(); local = null
                    }
                })
                texture?.let(p::setVideoTextureView)
                p.setMediaItem(MediaItem.fromUri(audioUri)); p.prepare(); p.play()
                if (!video) {
                    levels = try { decodeNoteWave(context, audioUri) }
                    catch (e: CancellationException) { throw e }
                    catch (_: Exception) { emptyList() }
                }
            } catch (e: CancellationException) { busy = false; throw e }
            catch (e: Exception) { error = mobileOperationError(e); busy = false; player?.release(); player = null; local?.delete(); local = null }
        }
    }
    DisposableEffect(api, url, lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) { preparation?.cancel(); player?.pause(); playing = false; busy = false }
        }
        lifecycle.lifecycle.addObserver(observer)
        onDispose {
            lifecycle.lifecycle.removeObserver(observer); preparation?.cancel(); player?.release(); player = null
            local?.delete(); local = null
        }
    }
    LaunchedEffect(playing) { while (playing) { position = player?.currentPosition ?: 0; delay(100) } }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (video) {
            Box(Modifier.sizeIn(maxWidth = 240.dp, maxHeight = 240.dp).size(224.dp).clip(CircleShape)
                .background(colors.glass).clickable(role = Role.Button, onClickLabel = if (playing) "Приостановить видео" else "Воспроизвести видеосообщение") { toggle() },
                contentAlignment = Alignment.Center) {
                AndroidView(factory = { TextureView(it).also { view ->
                    texture = view; player?.setVideoTextureView(view)
                    view.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> crop() }
                } }, modifier = Modifier.fillMaxSize())
                if (busy) CircularProgressIndicator(color = colors.accent, modifier = Modifier.size(38.dp))
                else if (!playing) Surface(shape = CircleShape, color = Color.Black.copy(alpha = .38f)) {
                    Icon(Icons.Default.PlayArrow, "Воспроизвести видеосообщение", tint = Color.White, modifier = Modifier.padding(12.dp).size(32.dp))
                }
                if (duration > 0) Surface(Modifier.align(Alignment.BottomCenter).padding(bottom = 15.dp), shape = RoundedCornerShape(12.dp), color = Color.Black.copy(alpha = .5f)) {
                    Text(noteClock(if (playing) position else duration), Modifier.padding(horizontal = 8.dp, vertical = 2.dp), color = Color.White, style = MaterialTheme.typography.labelSmall)
                }
            }
        } else {
            Row(Modifier.widthIn(max = 320.dp).fillMaxWidth().padding(vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilledIconButton(onClick = ::toggle, enabled = !busy, modifier = Modifier.size(44.dp), shape = CircleShape,
                    colors = IconButtonDefaults.filledIconButtonColors(containerColor = colors.accent, contentColor = Color.White)) {
                    if (busy) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp, color = colors.ink)
                    else Icon(if (playing) Icons.Default.Pause else Icons.Default.PlayArrow, if (playing) "Приостановить голосовое" else "Воспроизвести голосовое")
                }
                Column(Modifier.weight(1f)) {
                    NoteWave(levels, if (duration > 0) position.toFloat() / duration else 0f, colors.accent,
                        Modifier.fillMaxWidth().height(36.dp).semantics {
                            contentDescription = "Позиция голосового сообщения"
                            progressBarRangeInfo = ProgressBarRangeInfo(position.toFloat(), 0f..duration.coerceAtLeast(1).toFloat())
                            setProgress { value -> if (duration > 0) { position = value.toLong().coerceIn(0, duration); player?.seekTo(position); true } else false }
                        }.pointerInput(duration) { detectTapGestures { at ->
                            if (duration > 0) { position = (duration * (at.x / size.width).coerceIn(0f, 1f)).toLong(); player?.seekTo(position) }
                        } })
                    Text(if (busy) "Загрузка…" else if (duration > 0) noteClock(if (playing) position else duration) else "Голосовое сообщение",
                        style = MaterialTheme.typography.labelSmall, color = colors.muted)
                }
            }
        }
        if (error.isNotBlank()) Text(error, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
    }
}

// The server authorizes the exact original message both before processing and before display.
// No call to the remote transcription API, even on older servers.
@Composable
internal fun SocialVoiceAction(api: SocialnetApi, conversation: Long, message: Long, url: String) {
    val voice = url.removePrefix("/api/v1/voice/")
    if (url == voice || runCatching { java.util.UUID.fromString(voice).toString() }.getOrNull() != voice) return
    LocalVoiceAction(
        identity = "${api.profile}:$conversation:$message:$voice",
        authorize = {
            val permission = try {
                api.request("/conversations/$conversation/messages/$message/local-voice-access",
                    org.json.JSONObject().put("voice_id", voice), allowOffline = false)
            } catch (e: CancellationException) { throw e }
            catch (e: ApiFailure) {
                throw LocalSpeechFailure(if (e.status == 403) "Автор не разрешил расшифровку."
                    else "Не удалось подтвердить доступ к записи.")
            } catch (_: Exception) {
                throw LocalSpeechFailure("Для проверки разрешения подключитесь к сети.")
            }
            if (!permission.optBoolean("allowed")) throw LocalSpeechFailure("Нет разрешения на расшифровку.")
        },
        load = { api.download(url) },
    )
}
