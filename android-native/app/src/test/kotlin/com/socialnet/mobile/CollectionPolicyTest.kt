package com.socialnet.mobile

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneOffset
import org.junit.Assert.*
import org.junit.Test

class CollectionPolicyTest {
    @Test fun navigationIncludesTheFourNativeLibraries() {
        assertEquals(setOf("feeds","documents","bookmarks","scheduled"),collectionNames.keys)
        assertEquals(listOf("post","video","track"),bookmarkKinds.keys.toList())
        assertEquals(listOf("all","text","gif","archive"),documentKinds.keys.toList())
    }

    @Test fun wordsFollowTheServerGrammarAndDeduplicate() {
        assertEquals(listOf("таганай","рок-н-ролл","новый год"),
            collectionTerms(" #Таганай, ТАГАНАЙ,,рок-н-ролл, Новый   год "))
        assertEquals(emptyList<String>(),collectionTerms("",optional=true))
        assertNull(collectionTerms(""))
        assertNull(collectionTerms("х"))
        assertNull(collectionTerms("one, bad!"))
        assertNull(collectionTerms("а".repeat(51)))
        assertNull(collectionTerms((1..11).joinToString(","){"word$it"}))
    }

    @Test fun documentSearchAndPaginationPreserveFilters() {
        val path=documentsPath("gif","  a&b + с  ")
        assertEquals("/documents?limit=50&kind=gif&q=a%26b+%2B+%D1%81",path)
        assertEquals(path,collectionPagePath(path,null))
        assertEquals("$path&before=721",collectionPagePath(path,"721"))
        assertEquals("/bookmarks?before=4",collectionPagePath("/bookmarks","4"))
        assertThrows(IllegalArgumentException::class.java){collectionPagePath(path,"5&kind=all")}
        assertThrows(IllegalArgumentException::class.java){documentsPath("other","")}
    }

    @Test fun calendarsSpanEntireWeeksAndUseTheLocalDate() {
        for (month in listOf(YearMonth.of(2024,2),YearMonth.of(2026,8),YearMonth.of(2021,2))) {
            val days=publicationDays(month)
            assertEquals(DayOfWeek.MONDAY,days.first().dayOfWeek)
            assertEquals(DayOfWeek.SUNDAY,days.last().dayOfWeek)
            assertEquals(month.lengthOfMonth(),days.count { YearMonth.from(it)==month })
            assertEquals(0,days.size%7)
            assertTrue(days.zipWithNext().all{it.first.plusDays(1)==it.second})
        }
        assertEquals(LocalDate.of(2027,1,1),publicationDate("2026-12-31T22:00:00Z",ZoneOffset.ofHours(3)))
        assertNull(publicationDate("invalid"))
    }

    @Test fun dateAndPollDeadlinesMatchScheduledPostRules() {
        val now=1700000000000L
        assertNotNull(publicationIssue(now+29999,now,null))
        assertNull(publicationIssue(now+30000,now,null))
        assertNull(publicationIssue(now+31_536_000_000L,now,null))
        assertNotNull(publicationIssue(now+31_536_000_001L,now,null))
        assertNotNull(publicationIssue(now+30000,now,now+90000))
        assertNull(publicationIssue(now+30000,now,now+90001))
    }
}
