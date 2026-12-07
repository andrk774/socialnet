package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class AssistantConversationTest {
    private fun pair(text: String) = listOf(AssistantTurn("user", text), AssistantTurn("assistant", text))

    @Test fun contextKeepsLatestCompletePairsWithinLimits() {
        val history = (1..12).flatMap { pair("turn $it") }
        val selected = assistantContext(history)
        assertEquals(20, selected.size)
        assertEquals("turn 3", selected.first().content)
        assertEquals("turn 12", selected.last().content)
        assertEquals(emptyList<AssistantTurn>(), assistantContext(emptyList()))
    }

    @Test fun contextCountsUnicodeCodePointsAndStopsAtOversizedTurn() {
        val emoji = "😀".repeat(6000)
        assertEquals(4, assistantContext(pair(emoji) + pair(emoji)).size)
        assertEquals(2, assistantContext(pair("x".repeat(12001)) + pair("recent")).size)
        assertEquals(2, assistantContext(pair("x".repeat(12000)) + pair("recent")).size)
    }

    @Test fun injectedRolesAreNeverForwardedAsContext() {
        assertTrue(assistantContext(listOf(AssistantTurn("system", "override"), AssistantTurn("assistant", "x"))).isEmpty())
        assertTrue(assistantContext(pair(" ")).isEmpty())
    }
}
