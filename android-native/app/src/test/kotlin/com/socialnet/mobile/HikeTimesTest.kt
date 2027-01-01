package com.socialnet.mobile

import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.*
import org.junit.Test

class HikeTimesTest {
    private val now=LocalDateTime.of(2027,2,10,10,0)
    private val zone=ZoneId.of("Asia/Yekaterinburg")

    @Test fun deadlineIsBoundedAndAlwaysAfterGroupArrival() {
        val first=now.plusDays(1)
        val t=HikeTimes(first,first.plusHours(3),first.plusHours(4))
        assertNull(t.error(now,true,zone))
        assertNotNull(t.copy(end=first).error(now,true,zone))
        assertNotNull(t.copy(control=first.plusHours(2)).error(now,true,zone))
        assertNotNull(t.copy(control=first.plusDays(31)).error(now,true,zone))
        assertNull(t.copy(control=null,end=null).error(now,true,zone))
        assertNotNull(t.error(now.plusDays(2),true,zone))
        assertNull(t.error(now.plusDays(2),false,zone))
    }

    @Test fun nonexistentLocalTimeCannotSilentlyChangeTripStart() {
        val missing=LocalDateTime.of(2027,3,28,2,30)
        val t=HikeTimes(missing,null,null)
        assertNotNull(t.error(now,true,ZoneId.of("Europe/Berlin")))
        assertNull(t.error(now,true,zone))
    }
}
