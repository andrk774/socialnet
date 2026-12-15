package com.socialnet.mobile

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ListenProgressTest {
    private val progress = ListenProgress()

    @Test fun pauseRetainsProgressWithoutCountingIdleTime() {
        assertFalse(progress.record("song", 0, 6000, 0L))
        assertFalse(progress.record("song", 1000, 6000, 1000L))
        assertFalse(progress.record("song", 1000, 6000, 31000L))
        assertFalse(progress.record("song", 2000, 6000, 32000L))
        assertTrue(progress.record("song", 3000, 6000, 33000L))
    }

    @Test fun seekingForwardAndBackwardAddsNoListeningTime() {
        assertFalse(progress.record("song", 0, 8000, 0L))
        assertFalse(progress.record("song", 1000, 8000, 1000L))
        assertFalse(progress.record("song", 6500, 8000, 1100L))
        assertFalse(progress.record("song", 500, 8000, 1200L))
        assertFalse(progress.record("song", 3499, 8000, 4199L))
        assertTrue(progress.record("song", 3500, 8000, 4200L))
    }

    @Test fun shortTrackQualifiesAtHalfAndReportsOnlyOnce() {
        assertFalse(progress.record("short", 0, 2400, 0L))
        assertFalse(progress.record("short", 1199, 2400, 1199L))
        assertTrue(progress.record("short", 1200, 2400, 1200L))
        assertFalse(progress.record("short", 2000, 2400, 2000L))
    }

    @Test fun longTrackQualifiesAtThirtySecondsAndRetriesAfterOneMinute() {
        for (second in 0 until 30) {
            assertFalse(progress.record("long", second * 1000, 120000, second * 1000L))
        }
        assertTrue(progress.record("long", 30000, 120000, 30000L))
        progress.retry("long")
        assertFalse(progress.record("long", 89999, 120000, 89999L))
        assertTrue(progress.record("long", 90000, 120000, 90000L))
        assertFalse(progress.record("long", 91000, 120000, 91000L))
    }

    @Test fun switchingTracksResetsProgressAndIgnoresStaleRetry() {
        assertFalse(progress.record("first", 0, 4000, 0L))
        assertTrue(progress.record("first", 2000, 4000, 2000L))
        assertFalse(progress.record("second", 500, 4000, 2500L))
        progress.retry("first")
        assertFalse(progress.record("second", 1500, 4000, 3500L))
        assertTrue(progress.record("second", 2500, 4000, 4500L))
    }
}
