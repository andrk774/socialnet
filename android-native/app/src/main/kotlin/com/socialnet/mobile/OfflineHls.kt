package com.socialnet.mobile

import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.OutputStream
import kotlin.math.ceil

private const val MEDIA_LIMIT = 50L * 1024 * 1024
private const val MANIFEST_LIMIT = 1024L * 1024
private const val BAD_HLS = "Некорректный плейлист HLS"
private const val LARGE_HLS = "Трек больше 50 МБ"
private const val ENCRYPTED = "Защищённые потоки HLS доступны только онлайн"

private val attributes = Regex("""(?:^|,)([A-Z0-9-]+)=("[^"]*"|[^,]*)""")
private fun String.fields() = attributes.findAll(substringAfter(':')).associate {
    it.groupValues[1] to it.groupValues[2].removeSurrounding("\"")
}

private fun HttpUrl.child(ref: String): HttpUrl {
    val target = resolve(ref)
    require(ref.isNotEmpty() && ref.length <= 8192 && target != null &&
        target.scheme == scheme && target.host == host && target.port == port &&
        target.username.isEmpty() && target.password.isEmpty() && target.fragment == null
    ) { "Недопустимый адрес сегмента HLS" }
    return target
}

private data class Part(
    val url: HttpUrl, val range: LongRange?, val duration: String?, val discontinuity: Boolean
)

private fun range(value: String, previous: Part?, url: HttpUrl): LongRange {
    val count = value.substringBefore('@').toLongOrNull()
    val start = if ('@' in value) value.substringAfter('@').toLongOrNull()
        else previous?.takeIf { it.url == url }?.range?.last?.plus(1)
    require(count != null && count in 1..MEDIA_LIMIT && start != null && start in 0..Long.MAX_VALUE-count) { BAD_HLS }
    return start until start + count
}

// Construct a new local playlist from numeric fields only. Never let Media3 follow a
// source URI, key, metadata link or LL-HLS preload hint when opening a download.
private fun parseMedia(url: HttpUrl, lines: List<String>): List<Part> {
    require(lines.lastOrNull { it.startsWith("#EXT") || !it.startsWith('#') } == "#EXT-X-ENDLIST") {
        "Прямой эфир HLS нельзя скачать до завершения"
    }
    val parts = mutableListOf<Part>()
    var duration: String? = null
    var bytes: String? = null
    var discontinuity = false
    val decimal = Regex("""[0-9]{1,5}(?:\.[0-9]{1,9})?""")
    for (line in lines) {
        when {
            line.startsWith("#EXT-X-KEY:") -> require(line.fields()["METHOD"] == "NONE") { ENCRYPTED }
            line == "#EXT-X-GAP" || line.startsWith("#EXT-X-SKIP:") || line == "#EXT-X-I-FRAMES-ONLY" ->
                error("Плейлист HLS не содержит всех аудиосегментов")
            line == "#EXT-X-DISCONTINUITY" -> discontinuity = true
            line.startsWith("#EXT-X-MAP:") -> {
                val info = line.fields()
                val init = url.child(info["URI"].orEmpty())
                parts += Part(init, info["BYTERANGE"]?.let { range(it, null, init) }, null, discontinuity)
                discontinuity = false
            }
            line.startsWith("#EXTINF:") -> {
                val raw = line.substringAfter(':').substringBefore(',').trim()
                require(duration == null && raw.matches(decimal) && raw.toDouble() > 0) { BAD_HLS }
                duration = raw
            }
            line.startsWith("#EXT-X-BYTERANGE:") -> bytes = line.substringAfter(':')
            !line.startsWith('#') -> {
                val segment = url.child(line)
                parts += Part(segment, bytes?.let { range(it, parts.lastOrNull(), segment) },
                    requireNotNull(duration) { BAD_HLS }, discontinuity)
                duration = null
                bytes = null
                discontinuity = false
            }
        }
        require(parts.size <= 2048) { "Слишком много сегментов HLS" }
    }
    require(duration == null && bytes == null && parts.lastOrNull()?.duration != null) { BAD_HLS }
    return parts
}

private fun variant(url: HttpUrl, lines: List<String>): HttpUrl? {
    val variants = lines.indices.filter { lines[it].startsWith("#EXT-X-STREAM-INF:") }
    if (variants.isEmpty()) return null
    val tracks = lines.filter { it.startsWith("#EXT-X-MEDIA:") }.map { it.fields() }
        .filter { it["TYPE"] == "AUDIO" && !it["URI"].isNullOrBlank() }
    val audio = tracks.firstOrNull { it["DEFAULT"] == "YES" } ?: tracks.firstOrNull()
    if (audio != null) return url.child(audio.getValue("URI"))
    // Prefer an audio-only rendition, then the lowest advertised bandwidth.
    val selected = variants.minWith(compareBy<Int> { lines[it].contains("RESOLUTION=") }
        .thenBy { lines[it].fields()["BANDWIDTH"]?.toLongOrNull() ?: Long.MAX_VALUE })
    return url.child(requireNotNull(lines.getOrNull(selected + 1)?.takeUnless { it.startsWith('#') }) { BAD_HLS })
}

/** Runs on Dispatchers.IO. The caller atomically publishes the directory after success. */
internal class OfflineHls(
    client: OkHttpClient,
    private val headers: suspend (refresh: Boolean) -> Map<String, String>,
    private val checkNetwork: () -> Unit
) {
    private val http = client.newBuilder().followRedirects(false).followSslRedirects(false).build()

    private suspend fun copy(url: HttpUrl, range: LongRange?, out: OutputStream, limit: Long, manifest: Boolean = false): Long {
        val tooBig = if (manifest) "Плейлист HLS слишком большой" else LARGE_HLS
        val expected = range?.let { it.last - it.first + 1 }
        require(limit > 0 && (expected == null || expected <= limit)) { tooBig }
        for (refresh in listOf(false, true)) {
            currentCoroutineContext().ensureActive()
            checkNetwork()
            val req = Request.Builder().url(url).header("Accept-Encoding", "identity")
            headers(refresh).forEach { (k, v) -> req.header(k, v) }
            if (range != null) req.header("Range", "bytes=${range.first}-${range.last}")
            val call = http.newCall(req.build())
            val size = coroutineScope {
                val cancel = launch(start = CoroutineStart.UNDISPATCHED) {
                    try { awaitCancellation() } finally { call.cancel() }
                }
                try {
                    call.execute().use { response ->
                        if (response.code == 401 && !refresh) return@use null
                        if (!response.isSuccessful) throw ApiFailure(response.code, "Ошибка загрузки HLS")
                        if (range != null) {
                            require(response.code == 206 && response.header("Content-Range")?.startsWith(
                                "bytes ${range.first}-${range.last}/") == true) { "Сервер не поддерживает диапазоны HLS" }
                        } else require(response.code == 200) { BAD_HLS }
                        val length = response.body.contentLength()
                        require(length <= limit) { tooBig }
                        val input = response.body.byteStream()
                        val buffer = ByteArray(65536)
                        var total = 0L
                        while (true) {
                            ensureActive()
                            val n = input.read(buffer)
                            if (n < 0) break
                            total += n
                            require(total <= limit) { tooBig }
                            out.write(buffer, 0, n)
                        }
                        check(total > 0 && (length < 0 || total == length) &&
                            (expected == null || total == expected)) { "Загрузка HLS прервана" }
                        total
                    }
                } finally { cancel.cancel() }
            }
            if (size != null) return size
        }
        error(BAD_HLS)
    }

    private suspend fun playlist(url: HttpUrl): List<Part> {
        val content = ByteArrayOutputStream()
        copy(url, null, content, MANIFEST_LIMIT, manifest = true)
        val lines = content.toString("UTF-8").removePrefix("\uFEFF").lineSequence()
            .map { it.trim() }.filter { it.isNotEmpty() }.toList()
        require(lines.firstOrNull() == "#EXTM3U" && lines.size <= 16384) { BAD_HLS }
        require(lines.none { it.startsWith("#EXT-X-SESSION-KEY:") }) { ENCRYPTED }
        val next = variant(url, lines) ?: return parseMedia(url, lines)
        // Standard HLS has one multivariant playlist and one media playlist.
        content.reset()
        copy(next, null, content, MANIFEST_LIMIT, manifest = true)
        val media = content.toString("UTF-8").removePrefix("\uFEFF").lineSequence()
            .map { it.trim() }.filter { it.isNotEmpty() }.toList()
        require(media.firstOrNull() == "#EXTM3U" && media.size <= 16384 && variant(next, media) == null) { BAD_HLS }
        return parseMedia(next, media)
    }

    suspend fun save(url: HttpUrl, directory: File, progress: suspend (Int) -> Unit) {
        val parts = playlist(url)
        val target = ceil(parts.maxOf { it.duration?.toDouble() ?: 0.0 }).toInt()
        val local = StringBuilder("#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-TARGETDURATION:$target\n")
        check(directory.isDirectory || directory.mkdirs()) { "Не удалось создать папку HLS" }
        // A resumable staging area contains only a digest and completed byte counts.
        // Never store remote URLs. A different playlist invalidates all old segments.
        val digest = java.security.MessageDigest.getInstance("SHA-256")
        parts.forEach { digest.update((it.toString()+"\n").toByteArray()) }
        val signature = java.util.Base64.getEncoder().encodeToString(digest.digest())
        val media = File(directory,"media.bin")
        val checkpoint = File(directory,"resume")
        val records = if (checkpoint.isFile && checkpoint.length() <= 32768) checkpoint.readLines() else emptyList()
        val lengths = records.drop(1).map { it.toLongOrNull() ?: 0L }
        val completed = if (records.firstOrNull()==signature && lengths.size<=parts.size &&
            lengths.all { it in 1..MEDIA_LIMIT } && lengths.sum()<=minOf(media.length(),MEDIA_LIMIT)) lengths else emptyList()
        java.io.RandomAccessFile(media,"rw").use { it.setLength(completed.sum()) }
        checkpoint.writeText((listOf(signature)+completed.map { it.toString() }).joinToString("\n",postfix="\n"))
        var previous = -1
        var offset = 0L
        // A single data file keeps Android's file count and size checks constant even
        // for long playlists. Media3 reads the original segment boundaries via ranges.
        java.io.FileOutputStream(media,true).use { out ->
            parts.forEachIndexed { index, part ->
                currentCoroutineContext().ensureActive()
                val size = completed.getOrNull(index) ?: copy(part.url, part.range, out, MEDIA_LIMIT - offset).also {
                    checkpoint.appendText("$it\n")
                }
                if (part.discontinuity) local.appendLine("#EXT-X-DISCONTINUITY")
                if (part.duration == null) {
                    local.appendLine("#EXT-X-MAP:URI=\"media.bin\",BYTERANGE=\"$size@$offset\"")
                } else {
                    local.appendLine("#EXTINF:${part.duration},")
                    local.appendLine("#EXT-X-BYTERANGE:$size@$offset")
                    local.appendLine("media.bin")
                }
                offset += size
                val percent = ((index + 1) * 99 / parts.size)
                if (percent != previous) { progress(percent); previous = percent }
            }
            out.fd.sync()
        }
        checkpoint.delete()
        local.appendLine("#EXT-X-ENDLIST")
        File(directory, "index.m3u8").outputStream().use { out ->
            out.write(local.toString().toByteArray())
            out.fd.sync()
        }
    }
}
