package com.socialnet.mobile

import java.time.Duration
import java.time.Instant

internal data class AssistantSleepSession(val start: Instant, val end: Instant)

/** Attribute the complete night to the day it ended; overlapping imports count once. */
internal fun assistantSleepDuration(sessions: List<AssistantSleepSession>, range: AssistantHealthRange): Duration? {
    val selected = sessions.filter { it.start < it.end && it.end >= range.start && it.end <= range.end }.sortedBy { it.start }
    if (selected.isEmpty()) return null
    var start = selected.first().start
    var end = selected.first().end
    var total = Duration.ZERO
    for (session in selected.drop(1)) {
        if (session.start <= end) {
            if (session.end > end) end = session.end
        } else {
            total = total.plus(Duration.between(start, end))
            start = session.start; end = session.end
        }
    }
    return total.plus(Duration.between(start, end))
}

internal fun assistantSleepDurationText(duration: Duration): String {
    val minutes = duration.toMinutes()
    return "${minutes / 60} ч ${minutes % 60} мин (длительность сессий, включая возможные пробуждения)"
}
