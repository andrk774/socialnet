package com.socialnet.mobile

import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.*
import org.junit.Test

class MusicUpgradeTest {
    @Test fun unknownPreferencesHaveStableDefaults() {
        assertEquals("glow", coverMode(null))
        assertEquals("glow", coverMode("unsupported"))
        assertEquals("shuffle", lockButton("unsupported"))
        assertEquals("vinyl", coverMode("vinyl"))
        assertEquals("close", lockButton("close"))
        assertEquals("off", coverMode("off"))
        assertEquals("repeat", lockButton("repeat"))
    }

    @Test fun acceptsOnlyTheEntireRemainingSuffix() {
        assertEquals(100L,verifiedAudioLength(24L,76L,"bytes 24-99/100"))
        assertEquals(100L,verifiedAudioLength(24L,-1L,"bytes 24-99/100"))
        for (bad in listOf(null,"bytes 0-99/100","bytes 24-60/100","bytes 24-100/100",
            "bytes 24-99/*","bytes 24-99999999/100000000","bytes 24-99/100 extra")) {
            assertThrows(IllegalArgumentException::class.java) { verifiedAudioLength(24L,-1L,bad) }
        }
        assertThrows(IllegalArgumentException::class.java) { verifiedAudioLength(24L,77L,"bytes 24-99/100") }
    }

    @Test fun prioritizesWithoutPreemptingAndReleasesCancelledTickets() = runBlocking {
        withTimeout(3000L) {
            val slots=MusicSlots(1)
            val order=mutableListOf<String>()
            fun enqueue(label:String,priority:Boolean)=launch(start=CoroutineStart.UNDISPATCHED) {
                slots.withSlot(priority) { order.add(label) }
            }
            slots.withSlot(false) {
                enqueue("first",false)
                enqueue("cancelled",true).cancelAndJoin()
                enqueue("priority",true)
                enqueue("second",false)
                order.add("running")
            }
            slots.withSlot(false){order.add("last")}
            assertEquals(listOf("running","priority","first","second","last"),order)
        }
    }
}
