package com.socialnet.mobile

import java.io.File
import java.util.UUID
import org.junit.Assert.*
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TemporaryFolder

class AudioCachePolicyTest {
    @get:Rule val folder = TemporaryFolder()
    @Test fun cacheCanNeverConsumeTheReserve(){
        assertEquals(0L,cacheBudget(CACHE_RESERVE - 50,40,100))
        assertEquals(75L,cacheBudget(CACHE_RESERVE + 35,40,100))
        assertEquals(100L,cacheBudget(CACHE_RESERVE + 120,40,100))
    }
    @Test fun cleanupOnlyRemovesOldIncompleteEntries(){
        val dir=folder.newFolder()
        val now=System.currentTimeMillis()
        fun stale(name:String)=File(dir,name).apply{writeText("x");assertTrue(setLastModified(now-90_000_000))}
        val id=UUID.randomUUID()
        val pair=listOf(stale("$id.audio"),stale("$id.json"))
        val keep=listOf(stale("notes.part"),stale("manual.mp3"),File(dir,"$id.part").apply{writeText("x")})
        val garbage=listOf("part","audio","json").map{stale("${UUID.randomUUID()}.$it")}
        pruneInterruptedAudio(dir,now)
        assertTrue((pair+keep).all{it.exists()})
        assertTrue(garbage.none{it.exists()})
    }
}
