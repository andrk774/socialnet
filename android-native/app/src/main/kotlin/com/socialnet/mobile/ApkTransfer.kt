package com.socialnet.mobile

import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.EOFException
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/** One writer per private cache file. The caller checks SHA-256, package and signer before use. */
internal class ApkTransfer(private val client: OkHttpClient, private val retryDelayMs: Long = 1200) {
    @Volatile private var active: Call? = null
    fun cancel() = active?.cancel()

    suspend fun receive(release: AppRelease, partial: File, progress: suspend (Float) -> Unit) {
        if (partial.length() > release.size) reset(partial)
        for (attempt in 0..2) {
            currentCoroutineContext().ensureActive()
            val offset = partial.length()
            if (offset == release.size) return
            val request = Request.Builder().url(release.url).header("Accept-Encoding", "identity")
            if (offset > 0) {
                request.header("Range", "bytes=$offset-")
                request.header("If-Range", "\"" + release.sha256 + "\"")
            }
            val call = client.newCall(request.build())
            active = call
            try {
                currentCoroutineContext().ensureActive()
                call.execute().use { response ->
                    if (response.code == 416 && offset > 0) {
                        reset(partial)
                        throw IOException("Range rejected")
                    }
                    if (response.code in listOf(408, 502, 503, 504)) throw IOException("HTTP ${response.code}")
                    val start = when (response.code) {
                        200 -> 0L // Old server, or an If-Range mismatch. Never append a full response.
                        206 -> {
                            check(offset > 0 && response.header("Content-Range") ==
                                "bytes $offset-${release.size - 1}/${release.size}") { "Неверный диапазон обновления" }
                            offset
                        }
                        else -> error("Не удалось скачать обновление (${response.code})")
                    }
                    val length = response.body.contentLength()
                    check(length == -1L || length == release.size - start) { "Размер обновления изменился. Проверьте версию снова" }
                    check(partial.parentFile!!.usableSpace - 20L * 1024 * 1024 >= release.size - offset) {
                        "Недостаточно места для обновления"
                    }
                    var total = start
                    var percent = -1
                    val input = response.body.byteStream()
                    FileOutputStream(partial, start > 0).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            currentCoroutineContext().ensureActive()
                            val count = input.read(buffer)
                            if (count < 0) break
                            check(count <= release.size - total) { "Файл обновления превышает заявленный размер" }
                            output.write(buffer, 0, count)
                            total += count
                            val next = (total.toDouble() * 100 / release.size).toInt()
                            if (percent != next) {
                                percent = next
                                progress(total.toFloat() / release.size)
                            }
                        }
                    }
                    if (total < release.size) throw EOFException()
                }
                return
            } catch (e: IOException) {
                currentCoroutineContext().ensureActive()
                if (attempt == 2 || call.isCanceled()) throw e
            } finally {
                active = null
            }
            delay(retryDelayMs * (attempt + 1))
        }
    }

    private fun reset(file: File) {
        check(file.delete() || !file.exists()) { "Не удалось очистить незавершённую загрузку" }
    }
}
