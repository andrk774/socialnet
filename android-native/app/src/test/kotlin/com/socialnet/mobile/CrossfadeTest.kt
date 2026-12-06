package com.socialnet.mobile
import org.junit.Test
import org.junit.Assert.*
class CrossfadeTest {
 @Test fun disabledAndShortTracks(){assertEquals(0,crossfadeWindow(10000,0));assertEquals(2000,crossfadeWindow(4000,12));assertEquals(12000,crossfadeWindow(180000,30))}
 @Test fun fadeBoundaries(){assertEquals(0f,crossfadeFraction(1000,10000,3000),0f);assertEquals(.5f,crossfadeFraction(8500,10000,3000),.001f);assertEquals(1f,crossfadeFraction(11000,10000,3000),0f);assertEquals(0f,crossfadeFraction(10000,10000,0),0f)}
}
