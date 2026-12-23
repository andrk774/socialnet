package com.socialnet.mobile

internal data class SungWord(val ms: Int, val endMs: Int, val chars: IntRange)

internal data class Karaoke(
    val lines: List<LyricCue>,
    val words: List<List<SungWord>>,
    val estimatedLines: Boolean,
    val estimatedWords: Boolean
)

internal fun List<SungWord>.activeWord(position: Int): SungWord? {
    val i = binarySearchBy(position) { it.ms }
    val word = getOrNull(if (i >= 0) i else -i - 2)
    return word?.takeIf { position < it.endMs }
}

private val wordPattern = Regex("""\S+""")
private val wordStamp = Regex("""<(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?>""")
private val lrcPrefix = Regex("""(?im)^\s*\uFEFF?\[(?:\d+:|(?:ar|al|ti|au|by|re|ve|length|offset):)""")
private val offsetTag = Regex("""(?im)^\s*\uFEFF?\[offset:([+-]?\d{1,7})]\s*$""")

// The original text and the canonical LRC parser are independent of this display-only
// estimate. Allocate more of the interval to longer words without treating long names
// and URLs as an entire verse.
private fun weight(word: MatchResult) = word.value.codePointCount(0, word.value.length).coerceIn(2, 10)

private fun <T> distribute(values: List<T>, start: Int, end: Int, weight: (T) -> Int): List<Int> {
    val total = values.sumOf(weight).coerceAtLeast(1)
    var used = 0L
    return values.map {
        val ms = start + (used * (end - start) / total).toInt()
        used += weight(it)
        ms
    }
}

private fun approximateLines(text: String, duration: Int): List<LyricCue> {
    if (duration <= 0 || lrcPrefix.containsMatchIn(text) || wordStamp.containsMatchIn(text)) return emptyList()
    val lines = text.lineSequence().filter { it.isNotBlank() }.toList()
    if (lines.size > duration) return emptyList()
    val times = distribute(lines, 0, duration) { line -> wordPattern.findAll(line).sumOf(::weight) }
    return lines.mapIndexed { i, line -> LyricCue(times[i], line) }
}

private fun approximateWords(line: String, start: Int, end: Int): List<SungWord> {
    if (end <= start) return emptyList()
    val words = wordPattern.findAll(line).toList()
    val times = distribute(words, start, end, ::weight)
    return words.mapIndexedNotNull { i, word ->
        val until = times.getOrNull(i + 1) ?: end
        if (times[i] == until) null else SungWord(times[i], until, word.range)
    }
}

// Enhanced LRC timestamps are absolute. A closing stamp can mark the end of the
// final word, leaving an instrumental pause before the next line.
private fun markedWords(raw: String, start: Int, end: Int, offset: Int): Pair<String, List<SungWord>>? {
    if ('<' !in raw) return null
    val tags = wordStamp.findAll(raw).toList()
    if (tags.isEmpty() || raw.substring(0, tags.first().range.first).isNotBlank()) return null
    val times = tags.map {
        val (minutes, seconds, fraction) = it.destructured
        ((minutes.toInt() * 60 + seconds.toInt()) * 1000 + fraction.padEnd(3, '0').toInt() - offset)
            .coerceAtLeast(0)
    }
    if (times.first() < start || times.last() > end || times.zipWithNext().any { it.first >= it.second }) return null
    val line = StringBuilder()
    val words = mutableListOf<SungWord>()
    tags.forEachIndexed { i, tag ->
        val part = raw.substring(tag.range.last + 1, tags.getOrNull(i + 1)?.range?.first ?: raw.length)
        val first = part.indexOfFirst { !it.isWhitespace() }
        val until = times.getOrNull(i + 1) ?: end
        if (first >= 0 && until > times[i]) {
            val last = part.indexOfLast { !it.isWhitespace() }
            words += SungWord(times[i], until, line.length + first..line.length + last)
        }
        line.append(part)
    }
    return line.toString() to words
}

internal fun karaoke(text: String, duration: Int, supplied: List<LyricCue> = emptyList()): Karaoke {
    val timed = supplied.takeIf { cues ->
        cues.any { it.line.isNotBlank() } && cues.size <= 10_000 &&
            cues.all { it.ms >= 0 && (duration <= 0 || it.ms.toLong() <= duration.toLong() + 2000) } &&
            cues.zipWithNext().all { (a,b) -> a.ms < b.ms }
    } ?: lyricCues(text)
    val source = timed.ifEmpty { approximateLines(text, duration) }
    val lines = mutableListOf<LyricCue>()
    val words = mutableListOf<List<SungWord>>()
    var estimated = false
    val offset = offsetTag.findAll(text).lastOrNull()?.groupValues?.get(1)?.toInt() ?: 0
    source.forEachIndexed { i, cue ->
        val end = source.getOrNull(i + 1)?.ms ?: duration
        val marked = markedWords(cue.line, cue.ms, end, offset)
        val line = marked?.first ?: wordStamp.replace(cue.line, "")
        lines += LyricCue(cue.ms, line)
        val spans = marked?.second ?: approximateWords(line, cue.ms, end)
        if (spans.isNotEmpty() && marked == null) estimated = true
        words.add(spans)
    }
    return Karaoke(lines, words, timed.isEmpty() && lines.isNotEmpty(), estimated)
}

// An old lyric row can receive a tap during the frame in which the current track changes.
internal fun seekLyricLine(cue:LyricCue, duration:Int, expectedId:String, currentId:String?,
                          loading:Boolean, seek:(Int)->Unit):Boolean {
    if (loading || expectedId.isBlank() || currentId!=expectedId || cue.line.isBlank() || cue.ms !in 0 until duration) return false
    seek(cue.ms)
    return true
}
