package com.socialnet.mobile

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.android.gms.cast.CastMediaControlIntent
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaQueueItem
import com.google.android.gms.cast.MediaLoadRequestData
import com.google.android.gms.cast.MediaMetadata
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastOptions
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.CastState
import com.google.android.gms.cast.framework.OptionsProvider
import com.google.android.gms.cast.framework.SessionProvider
import com.google.android.gms.cast.framework.media.RemoteMediaClient
import com.google.android.gms.common.api.PendingResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume

class SocialCastOptions : OptionsProvider {
    override fun getCastOptions(context: Context): CastOptions = CastOptions.Builder()
        .setReceiverApplicationId(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID)
        .setStopReceiverApplicationWhenEndingSession(true)
        .build()
    override fun getAdditionalSessionProviders(context: Context): List<SessionProvider> = emptyList()
}

internal object TvSender {
    var cast by mutableStateOf<CastContext?>(null)
        private set
    var state by mutableStateOf(CastState.NOT_CONNECTED)
        private set
    var failure by mutableStateOf(false)
        private set
    private var starting = false

    fun initialize(context: Context) {
        if (cast != null || starting) return
        starting = true
        failure = false
        try {
            CastContext.getSharedInstance(context.applicationContext, Dispatchers.IO.asExecutor())
                .addOnCompleteListener { result ->
                    starting = false
                    if (result.isSuccessful) {
                        val value = result.result
                        value.addCastStateListener { state = it }
                        state = value.castState
                        cast = value
                    } else failure = true
                }
        } catch (_: Exception) {
            starting = false
            failure = true
        }
    }

    fun session() = cast?.sessionManager?.currentCastSession?.takeIf { it.isConnected }

    fun stop() {
        cast?.sessionManager?.endCurrentSession(true)
    }

    // Probe public playback as the receiver would, with no interceptors, cookie jar or redirects.
    private val anonymous by lazy {
        OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
            .callTimeout(8, TimeUnit.SECONDS).build()
    }

    suspend fun check(media: TvMedia): String? = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(media.url).header("Range", "bytes=0-0").build()
        try {
            anonymous.newCall(request).execute().use { response ->
                val content = response.header("Content-Type")?.substringBefore(';')
                when {
                    response.code in listOf(401, 403, 404) ->
                        "Телевизор не может открыть этот материал без входа. Используйте показ экрана."
                    response.isSuccessful && content.equals(media.mime, ignoreCase = true) -> null
                    // The public audio endpoint can redirect to the configured audio CDN.
                    media.music && response.isRedirect && response.header("Location")?.startsWith("https://") == true -> null
                    else -> "Сервер не подтвердил доступ к файлу. Попробуйте показ экрана."
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            "Не удалось проверить файл. Проверьте подключение к Интернету."
        }
    }

    private fun info(media: TvMedia): MediaInfo {
        val metadata = MediaMetadata(if (media.music) MediaMetadata.MEDIA_TYPE_MUSIC_TRACK else MediaMetadata.MEDIA_TYPE_MOVIE)
        metadata.putString(MediaMetadata.KEY_TITLE, media.title.ifBlank { if (media.music) "Музыка" else "Видео" })
        if (media.music && media.artist.isNotBlank()) metadata.putString(MediaMetadata.KEY_ARTIST, media.artist)
        return MediaInfo.Builder(media.url).setContentType(media.mime)
            .setStreamType(MediaInfo.STREAM_TYPE_BUFFERED).setMetadata(metadata).build()
    }

    fun loadQueue(session:CastSession, queue:List<TvMedia>, index:Int, start:Long): PendingResult<RemoteMediaClient.MediaChannelResult>? {
        if (session !== TvSender.session() || index !in queue.indices || queue.any { !it.music }) return null
        val items=queue.map { MediaQueueItem.Builder(info(it)).setAutoplay(true).build() }.toTypedArray()
        return session.remoteMediaClient?.queueLoad(items,index,com.google.android.gms.cast.MediaStatus.REPEAT_MODE_REPEAT_OFF,start,null)
    }

    fun load(session: CastSession, media: TvMedia, start: Long): PendingResult<RemoteMediaClient.MediaChannelResult>? {
        if (session !== TvSender.session()) return null
        val request = MediaLoadRequestData.Builder().setMediaInfo(info(media))
            .setCurrentTime(start).setAutoplay(true).build()
        return session.remoteMediaClient?.load(request)
    }
}

internal suspend fun PendingResult<RemoteMediaClient.MediaChannelResult>.tvSuccess(): Boolean =
    suspendCancellableCoroutine { continuation ->
        setResultCallback({ result ->
            if (continuation.isActive) continuation.resume(result.status.isSuccess)
        }, 18, TimeUnit.SECONDS)
        continuation.invokeOnCancellation { cancel() }
    }
