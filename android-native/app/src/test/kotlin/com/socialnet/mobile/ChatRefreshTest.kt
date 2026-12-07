package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class ChatRefreshTest {
    @Test fun deletedMessagesDisappearWithoutLosingOlderPages() {
        val old = (1L..100L).map { Line(it, "before", "") }
        val fresh = (51L..101L).filter { it != 73L && it != 100L }.map { Line(it, "after", "") }
        val result = reconcileChatLines(old, fresh, complete = false)
        assertEquals((1L..101L).filter { it != 73L && it != 100L }, result.map { it.id })
        assertEquals("before", result.first().body)
        assertEquals("after", result.last().body)
    }
    @Test fun aCompleteRefreshRemovesAllStaleRows() {
        val old = listOf(Line(1, "deleted", ""), Line(2, "old", ""))
        assertEquals(listOf(Line(2, "edited", "")), reconcileChatLines(old, listOf(Line(2, "edited", "")), complete = true))
        assertTrue(reconcileChatLines(old, emptyList(), complete = true).isEmpty())
    }
    @Test fun chatSearchAndFiltersComposeAndIgnoreOuterWhitespace() {
        val direct = Chat(1, "Анна", "До встречи", 0, kind = "direct")
        val group = Chat(2, "Друзья", "Анна отправила фото", 4, kind = "group")
        assertEquals(listOf(direct, group), filterChats(listOf(direct, group), " АННА ", 0))
        assertEquals(listOf(direct), filterChats(listOf(direct, group), "анна", 1))
        assertEquals(listOf(group), filterChats(listOf(direct, group), "анна", 2))
        assertEquals(listOf(group), filterChats(listOf(direct, group), "анна", 3))
        assertTrue(filterChats(listOf(direct, group), "не существует", 0).isEmpty())
    }
}
