package com.socialnet.mobile

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.Request
import org.json.JSONObject

internal fun videoKey(id: String): String? =
    runCatching { UUID.fromString(id).toString() }.getOrNull()?.takeIf { it == id }

internal fun downloadableVideo(id: String, path: String): Boolean =
    videoKey(id) != null && path.startsWith("/video/$id/") &&
        Regex("""[0-9]{3,4}p\.mp4""").matches(path.substringAfter("/video/$id/"))

internal fun completeVideo(file: File, expected: Long): Boolean =
    expected > 0 && file.isFile && file.length() == expected

/** Only completed MP4s in the current account's private storage can be opened.
 * A temporary directory is never visible in the offline library. */
internal class OfflineVideo private constructor(
    private val context: Context, private val api: SocialnetApi, internal val owner: Long,
) {
    private val root = File(context.noBackupFilesDir, "offline-video/$owner")
    companion object {
        private val writes = Mutex()
        suspend fun open(context: Context, api: SocialnetApi): OfflineVideo {
            val owner = MobileSync.get(context).videoOwner(api)
            return OfflineVideo(context.applicationContext, api, owner)
        }
    }
    private suspend fun checkOwner() {
        check(MobileSync.get(context).videoOwner(api) == owner) { "Аккаунт изменился" }
    }
    private fun entry(id: String) = File(root, requireNotNull(videoKey(id)))
    private fun read(dir: File): JSONObject? = runCatching {
        val meta = JSONObject(File(dir, "video.json").readText())
        require(meta.getString("id") == dir.name && downloadableVideo(dir.name, meta.getString("mp4_url")))
        require(completeVideo(File(dir, "video.mp4"), meta.getLong("saved_bytes")))
        meta
    }.getOrNull()

    suspend fun file(id: String): File? = withContext(Dispatchers.IO) {
        checkOwner()
        if (videoKey(id) == null || read(entry(id)) == null) null else File(entry(id), "video.mp4")
    }
    suspend fun videos(): List<JSONObject> = withContext(Dispatchers.IO) {
        checkOwner()
        root.listFiles().orEmpty().filter { videoKey(it.name) != null }
            .sortedByDescending { it.lastModified() }.mapNotNull(::read)
    }
    suspend fun remove(id: String) = withContext(Dispatchers.IO) {
        writes.withLock {
            checkOwner()
            check(entry(id).deleteRecursively()) { "Не удалось удалить копию с устройства." }
        }
    }
    // Only the authenticated owner can start an edit, even when the source post
    // belongs to them but embeds somebody else's video. Never edit the offline copy.
    suspend fun copyForEdit(id: String, output: File, progress: (Int) -> Unit) = withContext(Dispatchers.IO) {
        require(videoKey(id) != null)
        checkOwner()
        val video = api.request("/videos/"+id, allowOffline=false)
        check(video.getString("id")==id && video.getLong("owner_id")==owner && video.getString("status")=="ready") {
            "Редактировать можно только свои готовые видео."
        }
        val path = video.getString("mp4_url")
        require(downloadableVideo(id,path))
        download(path, output, progress) { require(it <= 1024L*1024*1024) { "Файл больше 1 ГБ" } }
        checkOwner()
    }

    private suspend fun download(path: String, file: File, progress: (Int)->Unit, checkTransfer:(Long)->Unit) = coroutineScope {
        val temp = requireNotNull(file.parentFile)
        val request = Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/') + api.mediaPath(path))
            .header("Accept-Encoding", "identity")
        api.mediaHeaders(path, forceRefresh = true).forEach { (k,v) -> request.header(k,v) }
        val call = api.networkClient().newBuilder().followRedirects(false).followSslRedirects(false)
            .callTimeout(30, TimeUnit.MINUTES).build().newCall(request.build())
        val cancel = launch(start = CoroutineStart.UNDISPATCHED) {
            try { awaitCancellation() } finally { call.cancel() }
        }
        try {
            call.execute().use { response ->
                if (response.code != 200) throw ApiFailure(response.code, "Видео недоступно для загрузки.")
                val size = response.body.contentLength()
                require(response.body.contentType()?.let { it.type == "video" && it.subtype == "mp4" } == true && size > 0) {
                    "Сервер не вернул полный файл MP4."
                }
                check(size <= temp.usableSpace - 32L * 1024 * 1024) { "Недостаточно памяти. Освободите место и повторите." }
                checkTransfer(size)
                val input = response.body.byteStream()
                val buffer = ByteArray(65536)
                var total = 0L
                var last = -1
                file.outputStream().use { out ->
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val n = input.read(buffer)
                        if (n < 0) break
                        total += n
                        check(total <= size) { "Получен неверный размер видео." }
                        out.write(buffer, 0, n)
                        val percent = (total * 99 / size).toInt()
                        if (last != percent) { checkTransfer(size); progress(percent); last = percent }
                    }
                    out.fd.sync()
                }
                if (!completeVideo(file, size)) throw IOException("Incomplete MP4")
            }
        } finally { cancel.cancel() }
    }

    suspend fun save(video: JSONObject, progress: (Int) -> Unit, checkTransfer: (Long) -> Unit = {}) = withContext(Dispatchers.IO) {
        val id = video.getString("id")
        val path = video.getString("mp4_url")
        require(downloadableVideo(id, path)) { "Для этого видео нет версии MP4." }
        writes.withLock {
            checkOwner()
            val target = entry(id)
            if (read(target) != null) return@withLock
            val temp = File(root, "$id.part")
            temp.deleteRecursively()
            check(temp.mkdirs()) { "Не удалось создать папку для видео." }
            try {
                val file = File(temp, "video.mp4")
                download(path, file, progress, checkTransfer)
                val meta = JSONObject(video.toString()).put("saved_bytes", file.length()).put("status", "ready")
                File(temp, "video.json").writeText(meta.toString())
                checkOwner()
                currentCoroutineContext().ensureActive()
                if (target.exists()) target.deleteRecursively()
                check(temp.renameTo(target)) { "Не удалось сохранить видео." }
            } finally { temp.deleteRecursively() }
        }
    }
}

@Composable internal fun OfflineVideoAction(store: OfflineVideo, video: JSONObject, saved: Boolean, removed: () -> Unit) {
    QueuedVideoAction(store, video, saved, removed)
}
