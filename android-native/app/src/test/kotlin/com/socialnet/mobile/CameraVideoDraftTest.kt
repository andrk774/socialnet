package com.socialnet.mobile

import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.io.IOException

class CameraVideoDraftTest {
    private val draft=CameraVideoDraft(File("local-test.mp4"))

    @Test fun neverUploadsBeforeConfirmation()=runBlocking {
        var called=false
        val result=runCatching{draft.ensureReady({called=true;"id"},{"ready"})}
        assertTrue(result.isFailure)
        assertFalse(called)
    }

    @Test fun waitForProcessingAndKeepIdAcrossNetworkFailure()=runBlocking {
        draft.accepted=true
        var uploads=0
        var polls=0
        suspend fun upload():String{uploads++;return "test-id"}
        assertTrue(runCatching{draft.ensureReady(::upload,{throw IOException()})}.isFailure)
        val id=draft.ensureReady(::upload,{polls++;if(polls<3)"processing" else "ready"},{})
        assertEquals("test-id",id)
        assertEquals(3,polls)
        assertEquals(1,uploads)
    }

    @Test fun timeoutAndFailureCannotPublishUnreadyVideo()=runBlocking {
        draft.accepted=true
        var polls=0
        val timeout=runCatching{draft.ensureReady({"id"},{polls++;"processing"},{})}
        assertTrue(timeout.isFailure)
        assertEquals(16,polls)
        val failed=runCatching{draft.ensureReady({error("Repeated upload")},{"failed"})}
        assertTrue(failed.exceptionOrNull()?.message?.contains("обработать")==true)
    }
}
