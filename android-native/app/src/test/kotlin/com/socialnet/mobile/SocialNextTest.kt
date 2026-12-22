package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class SocialNextTest {
    private fun mix(pool:List<String>, tail:List<String>) =
        radioBatch(pool,tail,{it},{it.take(1)})

    @Test fun clipReportsOnlyPlayedMidpointsAcrossSeeksAndBackground() {
        val coverage=ClipCoverage()
        for(ms in 0..1200 step 200) coverage.sample(ms,10000)
        coverage.interrupt()
        for(ms in 1800..2800 step 200) coverage.sample(ms,10000)
        for(ms in 8000..10000 step 200) coverage.sample(ms,10000)
        assertEquals(listOf(1,3,9,10),coverage.playedSeconds())
        for(ms in 0..1200 step 200) coverage.sample(ms,10000)
        assertEquals(listOf(1,3,9,10),coverage.playedSeconds())
    }
    @Test fun smallLibraryCyclesWithoutAdjacentRepeats() {
        val queue=mutableListOf("a")
        repeat(120) { queue.addAll(mix(listOf("a","b","b"),queue)) }
        assertEquals(121,queue.size)
        assertTrue(queue.zipWithNext().all{it.first!=it.second})
        assertTrue(mix(listOf("a","a",""),queue).isEmpty())
    }
    @Test fun rotationLimitsBatchAndAvoidsArtistRuns() {
        assertEquals(listOf("b1","a1","b2","a2"),mix(listOf("a1","a2","b1","b2"),listOf("a3")))
        val pool=(1..100).map{it.toString()}
        val next=mix(pool,pool.take(40))
        assertEquals(16,next.size)
        assertTrue(next.none{it in pool.take(40)})
    }
    @Test fun excludeStaleCallsAfterDelayOrRestart() {
        assertTrue(callPushIsFresh(5000,6000))
        assertFalse(callPushIsFresh(-1,200))
        assertFalse(callPushIsFresh(5000,500))
        assertFalse(callPushIsFresh(5000,50000))
    }
}
