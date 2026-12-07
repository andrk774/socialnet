package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class NotificationDecisionTest {
    private val items = listOf(NotificationItem(12, true, "message"), NotificationItem(11, false, "message"), NotificationItem(8, false, "like"))
    @Test fun baselineAndDeduplication() {
        assertEquals(NotificationDecision(12, false), notificationDecision(items, null, emptySet()))
        assertEquals(NotificationDecision(12, true), notificationDecision(items, 8, emptySet()))
        assertEquals(NotificationDecision(12, false), notificationDecision(items, 11, emptySet()))
        assertEquals(NotificationDecision(12, false), notificationDecision(items, 12, emptySet()))
        assertEquals(NotificationDecision(12, false), notificationDecision(emptyList(), 12, emptySet()))
    }
    @Test fun mutedTypesStillAdvanceCursor() {
        assertEquals(NotificationDecision(12, false), notificationDecision(items, 8, setOf("message")))
    }
    @Test fun quietHoursAcrossMidnightAndBoundaries() {
        assertTrue(quietMinute(23 * 60, 22 * 60, 8 * 60))
        assertTrue(quietMinute(7 * 60, 22 * 60, 8 * 60))
        assertFalse(quietMinute(8 * 60, 22 * 60, 8 * 60))
        assertFalse(quietMinute(12 * 60, 22 * 60, 8 * 60))
        assertFalse(quietMinute(12 * 60, 0, 0))
    }
}
