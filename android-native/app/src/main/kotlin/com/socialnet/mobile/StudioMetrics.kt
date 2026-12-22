package com.socialnet.mobile

import java.net.URLEncoder
import java.util.BitSet

internal fun studioPath(group: Long, area: String): String {
    require(group >= 0 && area.trim().length <= 80)
    return "/studio?area=" + URLEncoder.encode(area.trim(), "UTF-8") +
        if (group > 0) "&community=$group" else ""
}

internal fun validStudioRules(city: String, words: String, days: String, price: String) =
    city.length <= 80 && words.toByteArray().size <= 2000 && words.count { it == '\n' } < 50 &&
        days.toIntOrNull()?.let { it in 0..3650 } == true &&
        price.toIntOrNull()?.let { it in 0..100000 } == true

/** Only contiguous playback counts. Loops and overlapping ranges count once. */
internal class ClipCoverage {
    private val watched = BitSet()
    private var last = -1
    private var reached = 0
    fun interrupt() { last = -1 }

    // Match the web player: report 1-based seconds whose midpoint was played.
    // Don't include skipped ranges, or repeat samples when a clip loops.
    fun playedSeconds(): List<Int> = (1..180).filter { watched[it * 1000 - 500] }

    fun sample(position: Int, duration: Int): Int {
        if (duration !in 1..180_999 || position !in 0..duration) {
            interrupt()
            return 0
        }
        val start = last
        last = position
        if (start < 0 || position - start !in 1..500) return 0
        watched.set(start, position)
        val percent = watched.cardinality() * 100 / duration
        val threshold = when {
            percent >= 95 -> 95
            percent >= 75 -> 75
            percent >= 50 -> 50
            percent >= 25 -> 25
            else -> 1
        }
        if (threshold <= reached) return 0
        reached = threshold
        return threshold
    }
}
