package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class DirectorySearchTest {
    @Test fun coversEverySearchTabWithValidApiPaths() {
        assertEquals(listOf("all","users","communities","posts","clips","videos","tracks","articles","hikes","routes"),
            directoryKinds.keys.toList())
        for (kind in directoryKinds.keys) {
            assertEquals("/search?type=$kind&limit=50&q=test",directoryPath(kind,"  test "))
        }
        assertThrows(IllegalArgumentException::class.java) { directoryPath("bad&key=1","test") }
    }

    @Test fun filtersAndSocialHandlesApplyOnlyToPeople() {
        val people=PeopleFilters(city="New York",withPhoto=true)
        assertEquals("/search?type=users&limit=50&q=alex&city=New+York&with_photo=true",
            directoryPath("users"," @alex ",people))
        assertEquals("/search?type=posts&limit=50&q=%40alex%26ok%3D1",
            directoryPath("posts"," @alex&ok=1 ",people))
        assertEquals("/search?type=all&limit=50&q=AB",directoryPath("all","AB",people))
    }

    @Test fun linksOnlyPointToKnownPages() {
        assertEquals("p/42",directoryTarget("clips","42"))
        assertEquals("p/42",directoryTarget("posts","42"))
        assertEquals("articles/abc-42",directoryTarget("articles","abc-42"))
        assertEquals("trails/route_1",directoryTarget("routes","route_1"))
        assertEquals("events/abc",directoryTarget("hikes","abc"))
        assertEquals("u/alex",directoryTarget("users","alex"))
        assertEquals("c/club",directoryTarget("communities","club"))
        assertNull(directoryTarget("routes","../unsafe"))
        assertNull(directoryTarget("posts",""))
        assertNull(directoryTarget("videos","42"))
        assertNull(directoryTarget("tracks","42"))
    }
}
