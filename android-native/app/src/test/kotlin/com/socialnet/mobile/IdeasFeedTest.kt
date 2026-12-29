package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class IdeasFeedTest {
    private fun post(id: Long, title: String = "Фото") = IdeaPost(id, title, "Автор", "/cover", false, "")

    @Test fun tabsUseServerModesAndNewFiltersHaveNoCursor() {
        assertEquals("/feed/ideas?mode=day&limit=24", IdeaFilter().path())
        val filter = IdeaFilter(IdeaMode.TRENDING, "art", "  A+B & C  ")
        assertEquals("/feed/ideas?mode=trending&limit=24&topic=art&q=A%2BB+%26+C&before=9%2B%3D", filter.path("9+="))
        assertEquals("/feed/ideas?mode=personal&limit=24&topic=art&q=A%2BB+%26+C", filter.copy(mode = IdeaMode.PERSONAL).path())
    }

    @Test fun searchLimitIsInUnicodeCodePoints() {
        val expected = "я".repeat(63) + "🌅"
        assertEquals(expected, limitIdeaSearch(expected + "дальше"))
        assertEquals("🎈".repeat(64), limitIdeaSearch("🎈".repeat(65)))
        assertEquals("снег и лёд", limitIdeaSearch("снег\tи\nлёд"))
    }

    @Test fun pageOrderAndFirstCopyArePreservedAcrossOverlaps() {
        val first = IdeaPage(listOf(post(7), post(19)), "opaque")
        val next = first.append(IdeaPage(listOf(post(19, "повтор"), post(4))))
        assertEquals(listOf(post(7), post(19), post(4)), next.posts)
        assertNull(next.next)
        assertThrows(IllegalStateException::class.java) { first.append(IdeaPage(next = "opaque")) }
    }

    @Test fun savedPostsStayInTheirOwnPrivateCollection() {
        val original = IdeaCollection(12, setOf(19L, 41L))
        assertEquals(original, original.confirmed(41, 12, true))
        assertEquals(setOf(19L), original.confirmed(41, 12, false).posts)
        assertEquals(setOf(5L), original.confirmed(5, 304, true).posts)
        assertTrue(original.confirmed(5, 0, false).posts.isEmpty())
        assertThrows(IllegalArgumentException::class.java) { original.confirmed(5, 0, true) }
    }
}
