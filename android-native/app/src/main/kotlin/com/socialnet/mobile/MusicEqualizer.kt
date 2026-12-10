package com.socialnet.mobile

import kotlin.math.ln
import kotlin.math.roundToInt

/** Gains use Android Equalizer millibels (100 mB = 1 dB). */
data class MusicEqPreset(val id: String, val title: String, val description: String, val gains: List<Int>)

object MusicEqualizer {
    private val centers = listOf(60, 230, 910, 3600, 14000)
    const val CUSTOM = "custom"
    val presets = listOf(
        MusicEqPreset("flat", "Ровный", "Все частоты без усиления.", listOf(0, 0, 0, 0, 0)),
        MusicEqPreset("bass", "Больше баса", "Глубокие низкие частоты, мягкие высокие.", listOf(400, 250, 0, 0, -100)),
        MusicEqPreset("treble", "Больше высоких", "Больше деталей в верхнем диапазоне.", listOf(-100, 0, 0, 200, 350)),
        MusicEqPreset("vocal", "Вокал", "Голос выходит на первый план.", listOf(-150, 0, 250, 200, -100)),
        MusicEqPreset("pop", "Поп", "Выразительный вокал и лёгкий бас.", listOf(150, 100, 200, 100, 150)),
        MusicEqPreset("rock", "Рок", "Плотные ударные и яркие гитары.", listOf(300, 150, -100, 200, 250)),
        MusicEqPreset("electronic", "Электроника", "Глубина баса и чёткие высокие частоты.", listOf(350, 200, -100, 100, 300)),
        MusicEqPreset("dance", "Танцевальный", "Акцент на ритме и ударных.", listOf(350, 250, 0, 150, 200)),
        MusicEqPreset("hiphop", "Хип-хоп", "Насыщенный бас с акцентом на голосе.", listOf(400, 200, 100, 100, 0)),
        MusicEqPreset("jazz", "Джаз", "Мягкий бас и детали инструментов.", listOf(200, 100, 0, 150, 200)),
        MusicEqPreset("classical", "Классика", "Мягкая середина и открытые высокие.", listOf(150, 0, -100, 100, 200)),
        MusicEqPreset("acoustic", "Акустика", "Тепло струнных и ясная середина.", listOf(100, 150, 150, 200, 100)),
        MusicEqPreset("lounge", "Лаунж", "Мягкое звучание без резких высоких.", listOf(150, 100, 0, -100, -200)),
        MusicEqPreset("metal", "Метал", "Мощный низ и атака гитар.", listOf(300, 100, -150, 300, 200)),
        MusicEqPreset("podcast", "Подкасты", "Разборчивая речь с приглушённым басом.", listOf(-300, -100, 250, 200, -150)),
        MusicEqPreset("soft", "Мягкий", "Меньше баса и резкости на высоких частотах.", listOf(-200, -100, 0, -100, -250)),
    )

    fun preset(id: String): MusicEqPreset? = presets.firstOrNull { it.id == id }
    fun validMode(id: String?): String = id?.takeIf { it == CUSTOM || preset(it) != null } ?: "flat"
    fun curve(id: String, custom: List<Pair<Int, Int>>): List<Pair<Int, Int>> =
        if (id == CUSTOM) custom else centers.zip((preset(id) ?: presets.first()).gains)

    // Interpolate by frequency, not band index: devices expose different band layouts.
    fun gainAt(frequency: Int, curve: List<Pair<Int, Int>>, minimum: Int, maximum: Int): Int {
        require(minimum <= maximum)
        val points = curve.filter { it.first > 0 }.distinctBy { it.first }.sortedBy { it.first }
        if (points.isEmpty()) return 0.coerceIn(minimum, maximum)
        if (frequency <= points.first().first) return points.first().second.coerceIn(minimum, maximum)
        if (frequency >= points.last().first) return points.last().second.coerceIn(minimum, maximum)
        val right = points.indexOfFirst { it.first >= frequency }
        val a = points[right - 1]
        val b = points[right]
        val fraction = ln(frequency.toDouble() / a.first) / ln(b.first.toDouble() / a.first)
        return (a.second + (b.second.toDouble() - a.second) * fraction).roundToInt().coerceIn(minimum, maximum)
    }

    fun encodeCustom(points: List<Pair<Int, Int>>): String =
        points.take(32).joinToString(";") { "${it.first}:${it.second}" }

    fun decodeCustom(value: String?): List<Pair<Int, Int>> {
        if (value.isNullOrBlank() || value.length > 1024) return emptyList()
        val parts = value.split(';')
        if (parts.size > 32) return emptyList()
        val points = parts.map { part ->
            val pair = part.split(':')
            if (pair.size != 2) return emptyList()
            val hz = pair[0].toIntOrNull() ?: return emptyList()
            val gain = pair[1].toIntOrNull() ?: return emptyList()
            if (hz !in 1..100000 || gain !in Short.MIN_VALUE..Short.MAX_VALUE) return emptyList()
            hz to gain
        }
        if (points.distinctBy { it.first }.size != points.size) return emptyList()
        return points.sortedBy { it.first }
    }
}
