package com.socialnet.mobile

import java.io.InputStream
import java.io.OutputStream

internal const val POST_CHARACTER_LIMIT = 10_000
internal const val POST_SOURCE_LIMIT = 1024L * 1024 * 1024
internal const val POST_UPLOAD_LIMIT = 10 * 1024 * 1024

internal enum class PostAudience(val value: String, val label: String) {
    Everyone("everyone", "Все"),
    Friends("friends", "Друзья"),
    OnlyMe("only_me", "Только я"),
}

internal fun canCreatePersonalPost(clips: Boolean, authorId: Long?, ownWall: Boolean) =
    !clips && (authorId == null || ownWall)

internal fun String.postLength() = codePointCount(0, length)

internal fun canPublishPost(text: String, hasPhoto: Boolean, busy: Boolean): Boolean =
    !busy && (hasPhoto || text.isNotBlank()) && text.postLength() <= POST_CHARACTER_LIMIT

internal fun checkSourceSize(bytes: Long) {
    require(bytes > 0) { "Выбранный файл пуст." }
    require(bytes <= POST_SOURCE_LIMIT) { "Выберите фото размером до 1 024 МБ." }
}

// Some providers return a pipe with no reliable size. Count actual bytes as they arrive.
internal fun copyPhotoStream(input: InputStream, out: OutputStream, checkSpace: (Long) -> Unit) {
    val buffer = ByteArray(64 * 1024)
    var count = 0L
    while (true) {
        val n = input.read(buffer, 0, minOf(buffer.size.toLong(), POST_SOURCE_LIMIT - count + 1).toInt())
        if (n < 0) break
        if (n == 0) continue
        checkSpace(count)
        count += n
        checkSourceSize(count)
        out.write(buffer, 0, n)
    }
    checkSourceSize(count)
}

internal fun postSampleSize(width: Int, height: Int): Int {
    require(width in 1..65535 && height in 1..65535 && width.toLong() * height <= 512_000_000) {
        "Не удалось обработать размеры снимка. Выберите другое фото."
    }
    var sample = 1
    while (maxOf(width, height) > 4096 * sample ||
        ((width + sample - 1) / sample).toLong() * ((height + sample - 1) / sample) > 8_000_000) {
        sample *= 2
    }
    return sample
}

internal fun <T> prependPublished(created: T, items: List<T>, id: (T) -> Long): List<T> {
    val postId = id(created)
    return listOf(created) + items.filterNot { id(it) == postId }
}
