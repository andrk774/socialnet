package com.socialnet.mobile

import java.util.Locale

// Track credits are display strings, not account IDs. Preserve names like AC/DC
// and Simon & Garfunkel. Only use explicit collaboration or list separators.
private val creditBreak = Regex("""\s*[,;]\s*|\s+(?:feat\.?|ft\.?|featuring)\s+""", RegexOption.IGNORE_CASE)
internal fun musicArtists(credit: String): List<String> =
    creditBreak.split(credit).map { name -> name.trim { it.isWhitespace() || it == '\uFEFF' } }
        .filter { it.isNotBlank() && it != "null" }
        .distinctBy { it.lowercase(Locale.ROOT) }

internal fun hasMusicArtist(credit: String, name: String): Boolean =
    credit.trim().trim('\uFEFF').equals(name, ignoreCase = true) ||
        musicArtists(credit).any { it.equals(name, ignoreCase = true) }

internal data class LyricCue(val ms: Int, val line: String)
private val stamp = Regex("""\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?]""")
private val info = Regex("""\[(?:ar|al|ti|au|by|re|ve|length):.*]""", RegexOption.IGNORE_CASE)
private val offsetTag = Regex("""\[offset:([+-]?\d{1,7})]""", RegexOption.IGNORE_CASE)

/** Plain and partially timed lyrics stay verbatim, without guessing timestamps. */
internal fun lyricCues(text: String): List<LyricCue> {
    val lines = mutableListOf<LyricCue>()
    var offset = 0
    for (raw in text.lineSequence()) {
        val row = raw.trim().trimStart('\uFEFF')
        if (row.isEmpty() || info.matches(row)) continue
        val tag = offsetTag.matchEntire(row)
        if (tag != null) {
            offset = tag.groupValues[1].toInt()
            continue
        }
        var start = 0
        val times = mutableListOf<Int>()
        while (true) {
            val m = stamp.matchAt(row, start) ?: break
            val (minutes, seconds, fraction) = m.destructured
            times += (minutes.toInt() * 60 + seconds.toInt()) * 1000 + fraction.padEnd(3, '0').toInt()
            start = m.range.last + 1
        }
        if (times.isEmpty()) return emptyList()
        val line = row.substring(start).trim()
        if (times.size * line.length > 100_000) return emptyList()
        for (time in times) lines += LyricCue(time, line)
    }
    if (lines.none { it.line.isNotBlank() }) return emptyList()
    return lines.groupBy { (it.ms - offset).coerceAtLeast(0) }.toSortedMap().map { (ms, group) ->
        LyricCue(ms, group.map { it.line }.filter(String::isNotBlank).distinct().joinToString("\n"))
    }
}

internal fun List<LyricCue>.activeCue(position: Int): Int {
    val i = binarySearchBy(position) { it.ms }
    return if (i >= 0) i else -i - 2
}
