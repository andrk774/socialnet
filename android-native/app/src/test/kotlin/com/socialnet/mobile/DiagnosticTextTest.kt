package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class DiagnosticTextTest {
    @Test fun reportExcludesExceptionMessagesAndLimitsStack() {
        val error=IllegalStateException("Bearer secret-token /data/user/0/private.txt message from chat",RuntimeException("password=secret"))
        error.stackTrace=Array(100){StackTraceElement("com.socialnet.mobile.Example","load","/private/filename.txt",42)}
        val text=DiagnosticText.crash(error)
        assertTrue(text.contains("IllegalStateException"))
        assertTrue(text.contains("Example.load:42"))
        assertFalse(text.contains("secret"));assertFalse(text.contains("private"));assertFalse(text.contains("chat"))
        assertTrue(text.length<=2800)
    }
    @Test fun stripsNewlinesAndTruncatesDeviceMetadata() {
        assertEquals("model_injected",DiagnosticText.safe("model\ninjected"))
        assertEquals(40,DiagnosticText.safe("a".repeat(100),40).length)
    }
}
