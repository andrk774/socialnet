package com.socialnet.mobile

import java.security.MessageDigest
import org.junit.Assert.*
import org.junit.Test

class RecognitionFingerprintTest {
    @Test fun sharedFingerprintMatchesBackend() {
        var state = 123456789
        val samples = ShortArray(RecognitionFingerprint.SAMPLES) {
            state = state * 1664525 + 1013904223
            (state ushr 16).toShort()
        }
        val bytes = requireNotNull(RecognitionFingerprint.encode(samples))
        assertEquals(980, bytes.size)
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        assertEquals("ab55e856a5d08c2f84430a244566267cb64e43d787ec0674185a74e9a2f4f49b", digest)
    }

    @Test fun silenceIsNotSent() {
        assertNull(RecognitionFingerprint.encode(ShortArray(RecognitionFingerprint.SAMPLES)))
    }

    @Test fun onlyUnambiguousTicketLinks() {
        assertEquals("tickets.example.org", concertTicket("https://tickets.example.org/tour?q=2")?.host)
        assertEquals("tickets.example.org", concertTicket("HTTPS://tickets.example.org:443/Тур")?.host)
        listOf(
            "", "http://tickets.example.org", "intent://tickets.example.org", "https://",
            "https://example.org@other.example", "https://example.org:8443", "https://127.0.0.1/",
            "https://foo.local/", "https://example.org/\u202eabc", "https://example.org/" + "x".repeat(2048)
        ).forEach { assertNull(it, concertTicket(it)) }
    }
}
