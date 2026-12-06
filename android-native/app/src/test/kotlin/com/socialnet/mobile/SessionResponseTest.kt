package com.socialnet.mobile

import java.io.IOException
import okhttp3.*
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.BufferedSource
import org.junit.Assert.*
import org.junit.Test

class SessionResponseTest {
    private fun response(code: Int, body: ResponseBody) = Response.Builder()
        .request(Request.Builder().url("https://social.example/api/v1/auth/refresh").build())
        .protocol(Protocol.HTTP_1_1).code(code).message("test")
        .header("Set-Cookie", "__Host-social_session=new; Secure; HttpOnly; Path=/")
        .body(body).build()

    @Test fun rotationSurvivesInterruptedResponseBody() {
        var saved = emptyList<String>()
        val body = object : ResponseBody() {
            override fun contentType(): MediaType? = null
            override fun contentLength(): Long = 30
            override fun source(): BufferedSource {
                assertTrue(saved.single().contains("session=new"))
                throw IOException("VPN connection interrupted")
            }
        }
        try {
            response(200, body).readSessionBody { saved = it }
            fail("Expected network failure")
        } catch (_: IOException) { }
        assertEquals(1, saved.size)
    }

    @Test fun errorResponseAlsoPersistsCookieDeletionBeforeReadingBody() {
        var saved = emptyList<String>()
        val r = response(401, "{}".toResponseBody()).newBuilder()
            .header("Set-Cookie", "__Host-social_session=; Max-Age=0; Secure; Path=/").build()
        assertEquals("{}", r.readSessionBody { saved = it })
        assertTrue(saved.single().contains("Max-Age=0"))
    }

    @Test fun expiredSessionIsNotReportedAsAnIncorrectPassword() {
        assertTrue(unauthorizedMessage("/auth/login").contains("пароль"))
        assertFalse(unauthorizedMessage("/auth/refresh").contains("пароль"))
        assertTrue(unauthorizedMessage("/auth/mobile/exchange").contains("Mango ID"))
    }
}
