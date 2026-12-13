package com.socialnet.mobile

import java.time.ZoneId
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test

class PostActionsTest {
    @Test fun shortDateUsesLocalDayAndLanguage() {
        val iso = "2026-12-03T22:20:00Z"
        assertEquals("4 дек", shortPostDate(iso, Locale.forLanguageTag("ru"), ZoneId.of("Europe/Moscow")))
        assertEquals("Dec 3", shortPostDate(iso, Locale.US, ZoneId.of("UTC")))
        assertEquals("", shortPostDate("invalid", Locale.US))
    }

    @Test fun normalCountsAreExactAndLargeCountsStayCompact() {
        assertEquals(listOf("569", "1", "46", "0", "12K", "34M", "2B"),
            listOf(569, 1, 46, 0, 12345, 34567890, Int.MAX_VALUE).map(::postCounter))
    }
}
