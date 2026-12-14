package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class PeopleFiltersTest {
    @Test fun filteredShortQueriesAndHandles() {
        assertTrue(PeopleFilters(city="Казань").canSearch("а"))
        assertFalse(PeopleFilters(alphabetical=true).canSearch("а"))
        assertFalse(PeopleFilters(username=" @ ",city="  ").serverActive)
        assertEquals("&username=anna", PeopleFilters(username=" @anna ").query())
        assertTrue(PeopleFilters().canSearch("an"))
    }
    @Test fun rejectInvalidAgeAndAllowOpenRange() {
        assertNotNull(PeopleFilters(ageFrom="50",ageTo="20").error)
        assertNotNull(PeopleFilters(ageFrom="0").error)
        assertNotNull(PeopleFilters(ageTo="121").error)
        assertNull(PeopleFilters(ageFrom="18").error)
        assertNull(PeopleFilters(ageTo="80").error)
    }
    @Test fun filtersKeepLiteralValuesAndDoNotSendSortAsServerFilter() {
        assertFalse(PeopleFilters(alphabetical=true).serverActive)
        val value=PeopleFilters(city="Ростов-на-Дону",work="A & B",ageFrom="20",withPhoto=true)
        val query=value.query().trimStart('&').split('&').associate { val (k,v)=it.split('=',limit=2); k to java.net.URLDecoder.decode(v,"UTF-8") }
        assertEquals("A & B",query["work"])
        assertEquals("Ростов-на-Дону",query["city"])
        assertEquals("20",query["age_from"])
        assertEquals("true",query["with_photo"])
    }
}
