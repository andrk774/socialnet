package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

class AssistantSleepTest {
    private val range = assistantHealthRange(Instant.parse("2026-12-10T16:00:00Z"), ZoneId.of("Asia/Yekaterinburg"), AssistantHealthPeriod.TODAY)
    private fun session(start: String, end: String) = AssistantSleepSession(Instant.parse(start), Instant.parse(end))

    @Test fun fullNightAndNapCountOnceByWakeDate() {
        val night = session("2026-12-09T18:00:00Z", "2026-12-10T02:00:00Z")
        val nap = session("2026-12-10T08:00:00Z", "2026-12-10T08:30:00Z")
        val previous = session("2026-12-08T18:00:00Z", "2026-12-09T02:00:00Z")
        assertEquals(Duration.ofMinutes(510), assistantSleepDuration(listOf(night, night, nap, previous), range))
        assertTrue(assistantSleepDurationText(Duration.ofMinutes(510)).startsWith("8 ч 30 мин"))
    }

    @Test fun absentSleepIsNotZeroAndFutureSessionIsExcluded() {
        assertNull(assistantSleepDuration(emptyList(), range))
        assertNull(assistantSleepDuration(listOf(session("2026-12-10T15:00:00Z", "2026-12-10T17:00:00Z")), range))
    }

    @Test fun personalSleepQuestionPreparesOnlySleepAndCorrectSupportedPeriod() {
        val today = requireNotNull(assistantHealthQuestion("Сколько я сегодня спал?"))
        assertEquals(setOf(AssistantHealthMetric.SLEEP), today.selected)
        assertEquals(AssistantHealthPeriod.TODAY, today.period)
        assertEquals("Сколько я сегодня спал?", today.question)
        assertEquals(AssistantHealthPeriod.WEEK, assistantHealthQuestion("Мой сон за неделю")?.period)
        assertEquals(AssistantHealthPeriod.ALL, assistantHealthQuestion("Мой сон за всё время")?.period)
        assertNull(assistantHealthQuestion("Как улучшить сон?"))
        assertNull(assistantHealthQuestion("Текст песни про сон"))
    }
}
