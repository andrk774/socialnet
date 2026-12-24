package com.socialnet.mobile

import java.io.InputStream
import java.io.OutputStream
import org.junit.Assert.*
import org.junit.Test

class PersonalPostTest {
    @Test fun personalSurfaceOnly() {
        assertTrue(canCreatePersonalPost(false, null, false))
        assertTrue(canCreatePersonalPost(false, 5L, true))
        assertFalse(canCreatePersonalPost(false, 8L, false))
        assertFalse(canCreatePersonalPost(true, null, false))
        assertFalse(canCreatePersonalPost(true, 5L, true))
    }

    @Test fun validatePayloadAndLockWhileSending() {
        assertFalse(canPublishPost(" \n\t", false, false))
        assertTrue(canPublishPost("", true, false))
        assertTrue(canPublishPost("🎉".repeat(10_000), false, false))
        assertFalse(canPublishPost("🎉".repeat(10_001), true, false))
        assertFalse(canPublishPost("пост", true, true))
        assertEquals(listOf("everyone","friends","only_me"), PostAudience.entries.map { it.value })
    }

    @Test fun publicationSurvivesLateOrDuplicateListPages() {
        val old = listOf(8L, 7L)
        val list = prependPublished(9L, old) { it }
        assertEquals(listOf(9L, 8L, 7L), list)
        assertEquals(list, prependPublished(9L, list) { it })
    }

    @Test fun inputLimitAndServerLimitAreSeparate() {
        assertEquals(1_073_741_824L, POST_SOURCE_LIMIT)
        assertEquals(10_485_760, POST_UPLOAD_LIMIT)
        checkSourceSize(POST_SOURCE_LIMIT)
        for (size in listOf(-1L, 0L, POST_SOURCE_LIMIT + 1, Long.MAX_VALUE)) {
            assertThrows(IllegalArgumentException::class.java) { checkSourceSize(size) }
        }
    }

    private class GeneratedStream(var remaining: Long) : InputStream() {
        override fun read() = error("Unexpected single byte read")
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            check(len <= 65536)
            if (remaining == 0L) return -1
            val actual = minOf(len.toLong(), remaining)
            remaining -= actual
            return actual.toInt()
        }
    }

    @Test fun unknownLengthStreamIsBounded() {
        var received = 0L
        val output = object : OutputStream() {
            override fun write(b: Int) = error("Unexpected single byte write")
            override fun write(b: ByteArray, off: Int, len: Int) { received += len }
        }
        copyPhotoStream(GeneratedStream(POST_SOURCE_LIMIT), output) {}
        assertEquals(POST_SOURCE_LIMIT, received)
        received = 0
        val oversized = GeneratedStream(POST_SOURCE_LIMIT + 80)
        assertThrows(IllegalArgumentException::class.java) { copyPhotoStream(oversized, output) {} }
        assertEquals(79L, oversized.remaining)
        assertEquals(POST_SOURCE_LIMIT, received)
        assertThrows(IllegalArgumentException::class.java) { copyPhotoStream(GeneratedStream(0), output) {} }
        assertThrows(IllegalStateException::class.java) {
            copyPhotoStream(GeneratedStream(500), output) { error("No space") }
        }
    }

    @Test fun decoderBoundsBeforeAllocatingPixels() {
        assertEquals(1, postSampleSize(1920,1080))
        for ((w,h) in listOf(8064 to 6048, 20000 to 15000, 16000 to 30000, 1000 to 60000)) {
            val sample = postSampleSize(w,h)
            val x = (w + sample - 1) / sample
            val y = (h + sample - 1) / sample
            assertTrue(x <= 4096 && y <= 4096 && x.toLong() * y <= 8_000_000)
        }
        assertThrows(IllegalArgumentException::class.java) { postSampleSize(0, 560) }
        assertThrows(IllegalArgumentException::class.java) { postSampleSize(65535, 65535) }
        assertThrows(IllegalArgumentException::class.java) { postSampleSize(Int.MAX_VALUE, 500) }
    }
}
