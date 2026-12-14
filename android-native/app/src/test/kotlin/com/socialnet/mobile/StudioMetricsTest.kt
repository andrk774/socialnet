package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class StudioMetricsTest {
    @Test fun queryEncodesAreaAndOmitsPersonalGroup() {
        assertEquals("/studio?area=A%26B+%2B+C", studioPath(0, " A&B + C "))
        assertEquals("/studio?area=&community=45", studioPath(45, ""))
        assertThrows(IllegalArgumentException::class.java) { studioPath(-1, "") }
        assertThrows(IllegalArgumentException::class.java) { studioPath(1, "x".repeat(81)) }
    }

    @Test fun communityRulesMatchServerLimitsInBytesAndLines() {
        assertTrue(validStudioRules("Миасс", "Я".repeat(1000), "3650", "100000"))
        assertTrue(validStudioRules("", "", "0", "0"))
        assertFalse(validStudioRules("", "Ю".repeat(1001), "10", "5"))
        assertFalse(validStudioRules("", "a\n".repeat(50), "0", "0"))
        assertFalse(validStudioRules("", "", "-1", "0"))
        assertFalse(validStudioRules("", "", "", "1"))
        assertFalse(validStudioRules("", "", "0", "100001"))
    }

    @Test fun sendsEachThresholdOnce() {
        val coverage = ClipCoverage()
        val events = (0..10000 step 200).map { coverage.sample(it, 10000) }.filter { it > 0 }
        assertEquals(listOf(1, 25, 50, 75, 95), events)
        for (position in 0..10000 step 200) assertEquals(0, coverage.sample(position, 10000))
    }

    @Test fun seekingAndReplayingDoNotCountAsCompletion() {
        val coverage = ClipCoverage()
        repeat(5) {
            for (p in 0..2000 step 100) assertTrue(coverage.sample(p, 10000) <= 1)
            assertEquals(0, coverage.sample(9800, 10000))
            assertEquals(0, coverage.sample(10000, 10000))
        }
        coverage.interrupt()
        assertEquals(0, coverage.sample(100, 0))
        assertEquals(0, coverage.sample(200, 10000))
        assertEquals(0, coverage.sample(400, 10000))
    }
}
