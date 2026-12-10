package com.socialnet.mobile

import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.StepsRecord
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

class AssistantHealthTest {
    private val steps = AssistantHealthMetric.STEPS
    private val sleep = AssistantHealthMetric.SLEEP
    private val heart = AssistantHealthMetric.HEART_RATE
    private val range = assistantHealthRange(Instant.parse("2026-12-08T08:30:00Z"), ZoneId.of("Asia/Yekaterinburg"), AssistantHealthPeriod.TODAY)
    private fun summary() = AssistantHealthSummary(AssistantHealthSource.SAMSUNG, range, setOf(steps), setOf(steps.permission), mapOf(steps to "1234"))

    @Test fun todayStartsAtLocalMidnight() {
        assertEquals(Instant.parse("2026-12-07T19:00:00Z"), range.start)
        assertEquals(Instant.parse("2026-12-08T08:30:00Z"), range.end)
    }

    @Test fun weekIncludesTodayAndUsesCalendarDatesAcrossDst() {
        val week = assistantHealthRange(Instant.parse("2026-03-30T10:00:00Z"), ZoneId.of("Europe/Berlin"), AssistantHealthPeriod.WEEK)
        assertEquals(Instant.parse("2026-03-23T23:00:00Z"), week.start)
        assertEquals(Instant.parse("2026-03-30T10:00:00Z"), week.end)
    }

    @Suppress("INVISIBLE_MEMBER", "INVISIBLE_REFERENCE")
    @Test fun allTimeRequiresHistoryPermissionAndHasNoLowerDateLimit() {
        val all = assistantHealthRange(range.end, range.zone, AssistantHealthPeriod.ALL)
        assertTrue(all.allTime)
        assertThrows(IllegalArgumentException::class.java) {
            assistantHealthAggregateRequest(AssistantHealthSource.SAMSUNG, all, setOf(steps), setOf(steps.permission))
        }
        val grants = setOf(steps.permission, HEALTH_HISTORY_PERMISSION)
        val request = assistantHealthAggregateRequest(AssistantHealthSource.SAMSUNG, all, setOf(steps), grants)
        assertNull(request.timeRangeFilter.startTime)
        assertEquals(range.end, request.timeRangeFilter.endTime)
        assertEquals(setOf("com.sec.android.app.shealth"), request.dataOriginFilter.map { it.packageName }.toSet())
        val s = summary().copy(range = all, granted = grants)
        assertTrue(s.permissionsStillGranted(grants))
        assertFalse(s.permissionsStillGranted(setOf(steps.permission)))
        assertTrue(s.text().contains("всё время"))
        assertFalse(s.text().contains("1970"))
        assertFalse(s.copy(granted = setOf(steps.permission)).hasData)
    }

    @Test fun onlyAllTimeRequestsAdditionalHistoryAccess() {
        assertEquals(setOf(steps.permission), assistantHealthPermissions(setOf(steps), AssistantHealthPeriod.WEEK))
        assertEquals(setOf(steps.permission, HEALTH_HISTORY_PERMISSION), assistantHealthPermissions(setOf(steps), AssistantHealthPeriod.ALL))
    }

    @Test fun missingDeniedAndMeasuredZeroRemainDifferent() {
        val s = summary().copy(selected = setOf(steps, sleep, heart), granted = setOf(steps.permission, sleep.permission),
            values = mapOf(steps to "0", sleep to null, heart to "SECRET"))
        assertTrue(s.hasData)
        assertTrue(s.text().contains("Шаги: 0"))
        assertTrue(s.text().contains("Длительность сессий сна: нет записей"))
        assertTrue(s.text().contains("Пульс: средний, минимум и максимум: доступ не разрешён"))
        assertFalse(s.text().contains("SECRET"))
        assertFalse(s.copy(values = emptyMap()).hasData)
    }

    @Test fun unselectedValuesNeverReachPrompt() {
        val s = summary().copy(values = mapOf(steps to "1234", heart to "SECRET"))
        val prompt = assistantHealthPrompt("Моя активность?", s)
        assertTrue(prompt.contains("Samsung Health"))
        assertTrue(prompt.contains("Asia/Yekaterinburg"))
        assertFalse(prompt.contains("SECRET"))
        assertFalse(prompt.contains("Пульс:"))
    }

    @Test fun revokedPreviouslyGrantedPermissionInvalidatesSummary() {
        val s = summary().copy(selected = setOf(steps, sleep))
        assertTrue(s.permissionsStillGranted(setOf(steps.permission)))
        assertFalse(s.permissionsStillGranted(setOf(sleep.permission)))
        assertFalse(s.permissionsStillGranted(emptySet()))
    }

    @Test fun blankAndMissingDataCannotBeSent() {
        assertThrows(IllegalArgumentException::class.java) { assistantHealthPrompt("  ", summary()) }
        assertThrows(IllegalArgumentException::class.java) { assistantHealthPrompt("Вопрос", summary().copy(values = emptyMap())) }
        assertThrows(IllegalArgumentException::class.java) { assistantHealthPrompt("Вопрос", summary().copy(granted = emptySet())) }
    }

    @Test fun promptUsesUnicodeLimitWithoutSilentlyTruncating() {
        val overhead = assistantHealthPrompt("x", summary()).let { it.codePointCount(0, it.length) - 1 }
        val question = "😀".repeat(4000 - overhead)
        val prompt = assistantHealthPrompt(question, summary())
        assertEquals(4000, prompt.codePointCount(0, prompt.length))
        assertThrows(IllegalArgumentException::class.java) { assistantHealthPrompt(question + "x", summary()) }
    }

    // The pinned SDK hides request properties from callers; inspect them only here
    // to prove that the actual request cannot mix sources or read unselected metrics.
    @Suppress("INVISIBLE_MEMBER", "INVISIBLE_REFERENCE")
    @Test fun aggregationIsRestrictedToChosenAppAndPermittedSelectedMetrics() {
        val request = assistantHealthAggregateRequest(AssistantHealthSource.GOOGLE, range, setOf(steps, heart), setOf(steps.permission, sleep.permission))
        assertEquals(setOf("com.google.android.apps.fitness"), request.dataOriginFilter.map { it.packageName }.toSet())
        assertEquals(setOf(StepsRecord.COUNT_TOTAL), request.metrics)
        val samsung = assistantHealthAggregateRequest(AssistantHealthSource.SAMSUNG, range, setOf(heart), setOf(heart.permission))
        assertEquals(setOf("com.sec.android.app.shealth"), samsung.dataOriginFilter.map { it.packageName }.toSet())
        assertEquals(setOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX), samsung.metrics)
        assertThrows(IllegalArgumentException::class.java) {
            assistantHealthAggregateRequest(AssistantHealthSource.SAMSUNG, range, setOf(steps), setOf(sleep.permission))
        }
    }

    @Test fun healthSummaryAndDerivedAnswerAreExcludedFromSubsequentContext() {
        val earlier = listOf(AssistantTurn("user", "before"), AssistantTurn("assistant", "before answer"))
        val sensitive = listOf(AssistantTurn("user", "1234 steps", true), AssistantTurn("assistant", "derived health answer", true))
        val later = listOf(AssistantTurn("user", "later"), AssistantTurn("assistant", "later answer"))
        assertTrue(assistantContext(earlier + sensitive).isEmpty())
        assertEquals(later, assistantContext(earlier + sensitive + later))
        assertTrue(assistantContext(sensitive.map { if (it.role == "user") it.copy(sensitive = false) else it }).isEmpty())
    }
}
