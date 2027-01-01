package com.socialnet.mobile

import com.socialnet.mobile.theme.MotionLevel
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDateTime

class NativeSectionsTest {
    private val server="https://social.example/"

    @Test fun nativeNavigationPreservesDeepLinksAndChecksTheOrigin() {
        (travelSections.keys + collectionSections + readingSections + setOf("nearby","photos","services","services?tab=game","p/17","c/group")).forEach {
            assertEquals(it,nativeSection(server,server+it))
        }
        listOf("https://foreign.example/feeds", "http://social.example/feeds",
            "https://alice@social.example/feeds",server+"scheduled?community=0",server+"rides#ride-1",
            server+"services?tab=other",server+"services?tab=game&next=2",server+"photos/1",
            server+"photos%2F","https://social.example:9080/feeds",server+"p/-1",server+"p/9999999999999999999",server+"c/..",server+"admin?tab=users&user=-5").forEach { assertNull(nativeSection(server,it)) }
    }

    @Test fun commandsRespectDatesAndCapacity() {
        val now=LocalDateTime.of(2027,1,12,10,0)
        val ride=TripInput("rides","А","Б","",now.plusHours(1),1)
        assertTrue(ride.valid(now))
        assertFalse(ride.copy(seats=0).valid(now))
        assertFalse(ride.copy(seats=9).valid(now))
        assertFalse(ride.copy(time=now.plusDays(61)).valid(now))
        assertFalse(ride.copy(time=now).valid(now))
        assertTrue(ride.copy(section="companions",time=now,seats=20).valid(now))
        assertFalse(ride.copy(section="companions",time=now.minusDays(1)).valid(now))
        assertFalse(ride.copy(section="hikes",seats=501).valid(now))
        assertFalse(ride.copy(first="  ").valid(now))
    }

    @Test fun exportOnlyWellFormedLocations() {
        val a=TrailPoint(55.1,61.1,1000)
        val b=TrailPoint(55.4,61.2,5000)
        assertThrows(IllegalArgumentException::class.java){buildTrailFile(listOf(a))}
        assertThrows(IllegalArgumentException::class.java){buildTrailFile(listOf(a,b.copy(lon=Double.NaN)))}
        assertThrows(IllegalArgumentException::class.java){buildTrailFile(listOf(a,b.copy(lat=-92.0)))}
        val xml=buildTrailFile(listOf(a,b)).decodeToString()
        assertTrue(xml.contains("1970-01-01T00:00:01Z"))
        assertEquals(2,Regex("<trkpt ").findAll(xml).count())
        assertFalse(xml.contains("<author>"))
    }

    @Test fun editAndMotionDefaultsAreSafe() {
        val edit=VideoEdit()
        assertEquals(edit,edit.rotate().rotate().rotate().rotate())
        assertEquals("а".repeat(22)+"\nб",edit.withCaption("а".repeat(28)+"\nб\nв").caption)
        assertEquals(MotionLevel.Default,MotionLevel.resolve("unknown",true))
        assertEquals(0,MotionLevel.resolve("expressive",false).ms(400))
        assertTrue(MotionLevel.Subtle.ms(250) < MotionLevel.Default.ms(250))
    }
}
