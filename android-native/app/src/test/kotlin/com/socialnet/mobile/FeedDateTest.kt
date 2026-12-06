package com.socialnet.mobile
import org.junit.Test
import org.junit.Assert.*
import java.util.TimeZone
class FeedDateTest {
 @Test fun utcConvertsToDeviceTime(){val old=TimeZone.getDefault();try{TimeZone.setDefault(TimeZone.getTimeZone("Asia/Yekaterinburg"));assertTrue(feedDate("2026-11-16T09:53:00Z").endsWith("14:53"));assertTrue(feedDate("2026-11-16T22:53:00Z").startsWith("17 "));assertEquals("unknown",feedDate("unknown"))}finally{TimeZone.setDefault(old)}}
}
