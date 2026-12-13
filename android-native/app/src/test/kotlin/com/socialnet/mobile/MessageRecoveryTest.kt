package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MessageRecoveryTest {
    @Test fun requiresConsentAndEncryptedMessage() {
        assertNull(voluntaryExcerpt(true,false,"discarded draft"))
        assertNull(voluntaryExcerpt(false,true,"discarded draft"))
        assertEquals("selected text",voluntaryExcerpt(true,true," selected text "))
    }

    @Test fun rejectsBlankAndOverlongExcerpts() {
        for(text in listOf("   ","a".repeat(4001))) {
            assertThrows(IllegalArgumentException::class.java) { voluntaryExcerpt(true,true,text) }
        }
    }
}
