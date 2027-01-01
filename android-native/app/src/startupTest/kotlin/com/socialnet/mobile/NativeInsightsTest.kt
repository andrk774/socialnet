package com.socialnet.mobile

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.Instant
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class NativeInsightsTest {
    @Test fun dateBoundariesMatchInclusiveUtcWindow() {
        val first = LocalDate.parse("2024-01-01")
        assertEquals("start=2024-01-01&end=2025-01-01", InsightPeriod(first, first.plusDays(366)).query())
        assertEquals("start=2024-01-01&end=2024-01-01", InsightPeriod(first, first).query())
        assertThrows(IllegalArgumentException::class.java) { InsightPeriod(first, first.minusDays(1)) }
        assertThrows(IllegalArgumentException::class.java) { InsightPeriod(first, first.plusDays(367)) }
    }

    @Test fun csvEscapesSpreadsheetFormulasAndSeparators() {
        val post = InsightEntry(18, "post", "  =1+1;\"Привет\"", Instant.EPOCH, false, 2, 3, 0)
        val story = post.copy(kind = "story", description = "@name", archived = true, viewers = 7)
        val csv = insightsCsv(listOf(post, story))
        assertTrue(csv.startsWith("\uFEFF\"Тип\";"))
        assertTrue(csv.contains("\"'  =1+1;\"\"Привет\"\"\""))
        assertTrue(csv.contains("\"'@name\""))
        assertTrue(csv.contains("\"2\";\"3\";\"\"\r\n"))
        assertTrue(csv.endsWith("\"\";\"\";\"7\"\r\n"))
        assertEquals(5L, post.score)
        assertEquals(7L, story.score)
        assertTrue(story.matches("story", "archive"))
        assertFalse(story.matches("story", "active"))
        assertTrue(post.matches("post", "archive"))
        assertFalse(post.matches("story", "all"))
    }

    @Test fun smallAudienceGroupsAreNeverExposed() {
        fun group(n: Int) = JSONObject().put("kind", "age").put("label", "25–34").put("count", n)
        val result = JSONObject().put("groups", JSONArray().put(group(9)).put(group(10)).put(group(0)))
        assertEquals(10L, insightGroups(result).single().getLong("count"))
    }

    @Test fun retentionUsesAdjacentWindowsAndRealSampleThresholds() {
        assertNull(strongestClipDrop(List(12) { 3 }, 12))
        assertNull(strongestClipDrop(listOf(9, 9, 9, 0, 0, 0), 9))
        assertNull(strongestClipDrop(listOf(20, 20, 20, 18, 18, 18), 20))
        assertEquals(InsightDrop(4, 2, 15), strongestClipDrop(listOf(20, 20, 20, 17, 17, 17), 20))
        assertEquals(0, clipPercent(0, 0))
        assertEquals(67, clipPercent(2, 3))
        assertNull(insightsRate(emptyList()))
        val post = JSONObject().put("reach", 25).put("likes", 1).put("comments", 1).put("shares", 1)
        assertEquals(12.0, requireNotNull(insightsRate(listOf(post))), 0.0001)
    }
}
