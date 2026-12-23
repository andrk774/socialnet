package com.socialnet.mobile

import org.json.JSONArray
import org.json.JSONObject

/** Only these actions can run. No intents, URIs or model replies are evaluated as commands. */
internal enum class RoutineAction(val title: String, val local: Boolean = false) {
    PLAY("Продолжить", true), PAUSE("Пауза", true), NEXT("Следующий трек", true),
    PREVIOUS("Предыдущий трек", true), SLEEP("Уснуть под музыку", true),
    ROUTE("Маршрут"), DIAL("Позвонить"), SMS("Сообщение"), CHATS("Чаты"), MUSIC("Музыка"),
    FEED("Главная"), FRIENDS("Друзья"), SEARCH("Поиск"), NOTICES("Уведомления"), CLIPS("Клипы"),
    ALARM("Будильник"), TIMER("Таймер"), PHOTO("Фото"), VIDEO("Видео"), LIGHT("Яркость"),
    WEB("Найди"), TRANSLATE("Переведи"), HOME("Google Home"), DEVICES("Умный дом"),
    ON("Включи"), OFF("Выключи"), LENS("Поиск по фото"),
    DRIVE("За рулём"), REMIND("Напомни"), TORCH_ON("Включи фонарик"), TORCH_OFF("Выключи фонарик")
}

internal data class RoutineStep(val action: RoutineAction, val value: String = "") {
    fun display() = listOf(action.title, value).filter { it.isNotBlank() }.joinToString(" ")
}

internal data class UserRoutine(val phrase: String, val steps: List<String>)
internal val starterRoutines = listOf(
    UserRoutine("Иду на работу", listOf("Продолжить", "Маршрут")),
    UserRoutine("Иду спать", listOf("Пауза", "Будильник")),
    UserRoutine("Доброе утро", listOf("Продолжить", "Найди погода сегодня"))
)
internal fun routineKey(text: String) = text.trim().trimEnd('.', '!', '?').lowercase()
    .replace('ё', 'е').replace(Regex("\\s+"), " ").trim()

private val aliases = mapOf(
    "играй" to RoutineAction.PLAY, "продолжи" to RoutineAction.PLAY, "включи музыку" to RoutineAction.PLAY,
    "стоп" to RoutineAction.PAUSE, "поставь на паузу" to RoutineAction.PAUSE,
    "дальше" to RoutineAction.NEXT, "назад" to RoutineAction.PREVIOUS,
    "сообщения" to RoutineAction.CHATS, "навигация" to RoutineAction.ROUTE,
    "смс" to RoutineAction.SMS, "позвони" to RoutineAction.DIAL, "камера" to RoutineAction.PHOTO,
    "режим вождения" to RoutineAction.DRIVE, "перевод" to RoutineAction.TRANSLATE,
    "напоминание" to RoutineAction.REMIND
) + RoutineAction.entries.associateBy { routineKey(it.title) }

internal fun parseRoutineStep(raw: String): RoutineStep? {
    if (raw.length > 256 || raw.any(Char::isISOControl)) return null
    val text = raw.trim().replace(Regex("\\s+"), " ")
    val key = routineKey(text)
    aliases[key]?.let {
        if (it == RoutineAction.ON || it == RoutineAction.OFF) return null
        return RoutineStep(it)
    }
    if (key.startsWith("погода ") || key == "погода") return RoutineStep(RoutineAction.WEB, text)
    val prefix = key.substringBefore(' ')
    val action = aliases[prefix] ?: return null
    val arg = text.substringAfter(' ', "").trim()
    if (arg.isBlank()) return null
    val value = when (action) {
        RoutineAction.ON, RoutineAction.OFF -> {
            // Device names must not reinterpret phone settings as home controls.
            val target = routineKey(arg)
            if (target.substringBefore(' ') in setOf("телефон", "смартфон", "экран", "интернет", "музыку", "звук", "фонарик")) return null
            arg.takeIf { target.isNotBlank() && it.length in 1..80 } ?: return null
        }
        RoutineAction.ROUTE -> arg.replaceFirst(Regex("(?i)^до "), "")
        RoutineAction.DIAL -> arg.replace(Regex("[ ()-]"), "").takeIf {
            it.matches(Regex("\\+?[0-9]{3,15}"))
        } ?: return null
        RoutineAction.ALARM -> {
            val match = Regex("(?:на )?([01]?\\d|2[0-3])[:.]([0-5]\\d)[.!]?", RegexOption.IGNORE_CASE)
                .matchEntire(arg) ?: return null
            match.groupValues[1].padStart(2, '0') + ":" + match.groupValues[2]
        }
        RoutineAction.TIMER -> {
            val m = Regex("(?:на )?([0-9]{1,4})(?: мин(?:ут[уыа]?)?)?[.!]?", RegexOption.IGNORE_CASE)
                .matchEntire(arg) ?: return null
            m.groupValues[1].toInt().takeIf { it in 1..1440 }?.toString() ?: return null
        }
        RoutineAction.WEB, RoutineAction.TRANSLATE, RoutineAction.SMS, RoutineAction.REMIND -> arg
        else -> return null
    }
    return RoutineStep(action, value)
}

internal fun routineError(r: UserRoutine, others: List<UserRoutine>): String? {
    val name = routineKey(r.phrase)
    if (name.length !in 2..48 || r.phrase.length > 48 || r.phrase.any(Char::isISOControl))
        return "Укажите фразу от 2 до 48 символов"
    if (parseRoutineStep(name) != null || others.any { routineKey(it.phrase) == name })
        return "Эта команда уже занята"
    if (r.steps.size !in 1..8) return "Нужно от 1 до 8 действий"
    r.steps.forEachIndexed { i, line ->
        val step = parseRoutineStep(line) ?: return "Проверьте действие № " + (i + 1)
        if (i < r.steps.lastIndex && !step.action.local)
            return "Открытие раздела или приложения ставьте последним"
    }
    return null
}

internal fun planRoutine(input: String, routines: List<UserRoutine>): List<RoutineStep>? {
    if (input.length > 256) return null
    val r = routines.singleOrNull { routineKey(it.phrase) == routineKey(input) }
        ?: return parseRoutineStep(input)?.let { listOf(it) }
    if (routineError(r, emptyList()) != null) return null
    return r.steps.map { parseRoutineStep(it) ?: return null }
}

internal fun encodeRoutines(items: List<UserRoutine>) = JSONArray().apply {
    items.forEach { put(JSONObject().put("phrase", it.phrase).put("steps", JSONArray(it.steps))) }
}.toString()

internal fun loadRoutines(saved: String?): List<UserRoutine> {
    if (saved == null) return starterRoutines
    return runCatching {
        val data = JSONArray(saved)
        require(data.length() <= 40)
        buildList<UserRoutine> {
            for (i in 0 until data.length()) {
                val item = data.getJSONObject(i)
                val steps = item.getJSONArray("steps")
                val r = UserRoutine(item.getString("phrase"), List(steps.length()) { steps.getString(it) })
                require(routineError(r, this) == null)
                add(r)
            }
        }
    }.getOrDefault(starterRoutines)
}
