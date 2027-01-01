package com.socialnet.mobile

import java.net.URLEncoder
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

internal val collectionNames = mapOf("feeds" to "Мои ленты", "bookmarks" to "Закладки",
    "documents" to "Документы", "scheduled" to "Отложенные записи")
internal val bookmarkKinds = linkedMapOf("post" to "Записи", "video" to "Видео", "track" to "Музыка")
internal val documentKinds = linkedMapOf("all" to "Все файлы", "text" to "Текстовые", "gif" to "GIF", "archive" to "Архивы")

private val searchTerm = Regex("""[\p{L}\p{N}][\p{L}\p{N} -]{0,48}[\p{L}\p{N}]""")
internal fun collectionTerms(text: String, optional: Boolean = false): List<String>? {
    val words = text.split(',').map { it.trim().removePrefix("#").trim().lowercase().replace(Regex("\\s+")," ") }
        .filter { it.isNotEmpty() }.distinct()
    return words.takeIf { (optional || it.isNotEmpty()) && it.size <= 10 && it.all(searchTerm::matches) }
}

internal fun documentsPath(kind: String, text: String): String {
    require(kind in documentKinds)
    return "/documents?limit=50&kind=$kind&q=" + URLEncoder.encode(text.trim().take(120), "UTF-8")
}
internal fun collectionPagePath(path: String, cursor: String?): String {
    if (cursor == null) return path
    require(cursor.toLongOrNull()?.let { it > 0 } == true)
    return path + (if ('?' in path) "&" else "?") + "before=$cursor"
}

internal fun publicationDays(month: YearMonth): List<LocalDate> {
    val offset = month.atDay(1).dayOfWeek.value - 1
    val first = month.atDay(1).minusDays(offset.toLong())
    val count = (offset + month.lengthOfMonth() + 6) / 7 * 7
    return List(count) { first.plusDays(it.toLong()) }
}
internal fun publicationDate(iso: String, zone: ZoneId = ZoneId.systemDefault()): LocalDate? =
    runCatching { Instant.parse(iso).atZone(zone).toLocalDate() }.getOrNull()

internal fun publicationIssue(at: Long, now: Long, pollEnd: Long?): String? = when {
    at < now + 30_000 -> "Выберите время хотя бы на 30 секунд позже текущего."
    at > now + 31_536_000_000L -> "Публикацию можно отложить максимум на год."
    pollEnd != null && pollEnd <= at + 60_000 -> "До закрытия опроса должна оставаться хотя бы минута."
    else -> null
}
