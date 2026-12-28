package com.socialnet.mobile

import java.io.ByteArrayOutputStream
import org.junit.Assert.*
import org.junit.Test

class AttachmentProgressStreamTest {
    @Test fun twentyFilesKeepIndependentProgressAndNeverClaimAcknowledgement() {
        for(index in 0 until 20) {
            val bytes=ByteArrayOutputStream();val progress=mutableListOf<Int>()
            val stream=AttachmentProgressStream(bytes,100){progress.add(it)}
            stream.write(ByteArray(20){index.toByte()});stream.write(ByteArray(79){index.toByte()});stream.write(index)
            assertEquals(100,bytes.size())
            assertEquals(listOf(19,98,99),progress)
            assertTrue(bytes.toByteArray().all{it==index.toByte()})
        }
    }
}
