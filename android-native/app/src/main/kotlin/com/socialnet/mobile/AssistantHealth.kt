package com.socialnet.mobile

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal enum class AssistantHealthSource(val title: String, val packageName: String) {
    SAMSUNG("Samsung Health", "com.sec.android.app.shealth"),
    GOOGLE("Google Fit", "com.google.android.apps.fitness")
}

internal enum class AssistantHealthMetric(val title: String, val permission: String) {
    STEPS("Шаги", "android.permission.health.READ_STEPS"),
    DISTANCE("Расстояние", "android.permission.health.READ_DISTANCE"),
    EXERCISE("Длительность тренировок", "android.permission.health.READ_EXERCISE"),
    SLEEP("Длительность сессий сна", "android.permission.health.READ_SLEEP"),
    HEART_RATE("Пульс: средний, минимум и максимум", "android.permission.health.READ_HEART_RATE")
}

internal enum class AssistantHealthPeriod(val title: String, val days: Long) {
    TODAY("Сегодня", 1), WEEK("7 дней", 7), ALL("Всё время", 0)
}

internal const val HEALTH_HISTORY_PERMISSION = "android.permission.health.READ_HEALTH_DATA_HISTORY"
internal data class AssistantHealthQuestion(val question: String, val selected: Set<AssistantHealthMetric>, val period: AssistantHealthPeriod)

/** Route personal sleep questions to a reviewed summary, never read records here. */
internal fun assistantHealthQuestion(text: String): AssistantHealthQuestion? {
    val words = text.lowercase().replace('ё', 'е').split(Regex("[^а-яa-z0-9]+"))
    val sleep = words.any { it in setOf("сон", "сна", "сне", "спал", "спала", "сплю", "выспался", "выспалась", "sleep", "slept") }
    val personal = words.any { it in setOf("я", "мой", "моя", "мое", "мои", "меня", "мне", "спал", "спала", "сплю", "выспался", "выспалась", "my", "i") }
    if (!sleep || !personal) return null
    val period = when {
        "неделю" in words || "недели" in words || "week" in words -> AssistantHealthPeriod.WEEK
        ("все" in words && ("время" in words || "период" in words)) || ("all" in words && "time" in words) -> AssistantHealthPeriod.ALL
        else -> AssistantHealthPeriod.TODAY
    }
    return AssistantHealthQuestion(text.trim(), setOf(AssistantHealthMetric.SLEEP), period)
}
internal data class AssistantHealthRange(val start: Instant, val end: Instant, val zone: ZoneId, val allTime: Boolean = false)

internal fun assistantHealthRange(now: Instant, zone: ZoneId, period: AssistantHealthPeriod) =
    if (period == AssistantHealthPeriod.ALL) AssistantHealthRange(Instant.EPOCH, now, zone, allTime = true)
    else AssistantHealthRange(now.atZone(zone).toLocalDate().minusDays(period.days - 1).atStartOfDay(zone).toInstant(), now, zone)

internal fun assistantHealthPermissions(selected: Set<AssistantHealthMetric>, period: AssistantHealthPeriod): Set<String> =
    selected.map { it.permission }.toSet() + if (period == AssistantHealthPeriod.ALL) setOf(HEALTH_HISTORY_PERMISSION) else emptySet()

/** Aggregated values only. Missing records are different from a measured zero. Never persisted. */
internal data class AssistantHealthSummary(
    val source: AssistantHealthSource,
    val range: AssistantHealthRange,
    val selected: Set<AssistantHealthMetric>,
    val granted: Set<String>,
    val values: Map<AssistantHealthMetric, String?>
) {
    val hasData: Boolean get() = (!range.allTime || HEALTH_HISTORY_PERMISSION in granted) && selected.any { it.permission in granted && values[it] != null }
    fun permissionsStillGranted(current: Set<String>) =
        (!range.allTime || (HEALTH_HISTORY_PERMISSION in granted && HEALTH_HISTORY_PERMISSION in current)) &&
        selected.filter { it.permission in granted }.all { it.permission in current }

    fun text(): String {
        val format = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm").withZone(range.zone)
        return buildString {
            appendLine("Источник: ${source.title} через Health Connect")
            appendLine(if (range.allTime) "Период: всё время — доступная история до ${format.format(range.end)} (${range.zone.id})"
                else "Период: ${format.format(range.start)} — ${format.format(range.end)} (${range.zone.id})")
            AssistantHealthMetric.entries.filter { it in selected }.forEach {
                val value = if (it.permission !in granted) "доступ не разрешён" else values[it] ?: "нет записей"
                appendLine("${it.title}: $value")
            }
            if (AssistantHealthMetric.SLEEP in selected && !range.allTime) appendLine("Сон: полные сессии, завершившиеся в указанном периоде; учитывается начало предыдущей ночью.")
            append("Учитываются только записи выбранного приложения. Синхронизация может запаздывать; отсутствие записей не означает нулевую активность.")
        }
    }
}

internal fun assistantHealthPrompt(question: String, summary: AssistantHealthSummary): String {
    require(question.isNotBlank()) { "Введите вопрос для ассистента." }
    require(summary.hasData) { "Нет данных для отправки. Проверьте синхронизацию выбранного приложения." }
    val prompt = "${question.trim()}\n\n${summary.text()}\n\n" +
        "Используй только эту сводку и указанный период. Длительность сессий сна не равна точному времени сна без пробуждений. Не делай выводов по отсутствующим данным и не ставь диагноз. Если данных недостаточно, скажи об этом."
    require(prompt.codePointCount(0, prompt.length) <= 4000) { "Сократите вопрос: вместе со сводкой допустимо до 4000 символов." }
    return prompt
}

internal enum class AssistantHealthAvailability { AVAILABLE, UPDATE_REQUIRED, UNAVAILABLE }

internal interface AssistantHealthAccess {
    fun availability(): AssistantHealthAvailability
    fun historyAvailable(): Boolean = false
    suspend fun grantedPermissions(): Set<String>
    suspend fun read(source: AssistantHealthSource, range: AssistantHealthRange, selected: Set<AssistantHealthMetric>): AssistantHealthSummary
    suspend fun disconnect()
}
