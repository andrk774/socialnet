package com.socialnet.mobile

import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException

class UpdateDeliveryTest {
    @get:Rule val temp = TemporaryFolder()
    private val base = "https://social.example.org/"
    private val release = AppRelease(22, "0.2.7", 6, "c".repeat(64), base + "static/downloads/android/update.apk", "")

    @Test fun onlyOncePerNewerVersionAndChannel() {
        assertEquals("debug", UpdatePolicy.channel(true))
        assertEquals("release", UpdatePolicy.channel(false))
        assertTrue(UpdatePolicy.shouldNotify(22, 21, 0))
        assertFalse(UpdatePolicy.shouldNotify(22, 22, 0))
        assertFalse(UpdatePolicy.shouldNotify(21, 22, 0))
        assertFalse(UpdatePolicy.shouldNotify(22, 21, 22))
        assertFalse(UpdatePolicy.shouldNotify(22, 21, 23))
        assertTrue(UpdatePolicy.shouldNotify(23, 21, 22))
    }

    @Test fun nativeProfilesAreLimitedToThisInstallation() {
        assertEquals("a_3", profileUsername(base, base + "u/a_3"))
        assertEquals("Someone", profileUsername(base, base + "u/Someone/?tab=wall#id"))
        listOf("http://social.example.org/u/name","https://user@social.example.org/u/name",
            "https://social.example.org:8080/u/name", "https://elsewhere.org/u/name",
            base+"im/u/123", base+"u/ab", base+"u/x%2Fy", base+"u/anna/photos",
            base+"u/"+"a".repeat(33), "bad uri").forEach { assertNull(it, profileUsername(base, it)) }
    }

    private fun reply(request: Request, code: Int, text: String, range: String? = null): Response {
        val builder = Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
            .message("Test").code(code).body(text.toResponseBody())
        if (range != null) builder.header("Content-Range", range)
        return builder.build()
    }

    private fun transfer(handler: (Request) -> Response) = ApkTransfer(
        OkHttpClient.Builder().addInterceptor { handler(it.request()) }.build(), 0)

    @Test fun shortReadThenResumeOnRetry() = runBlocking {
        val file = temp.newFile()
        var attempts = 0
        val t = transfer { request ->
            assertEquals("identity", request.header("Accept-Encoding"))
            if (++attempts == 1) {
                assertNull(request.header("Range"))
                reply(request, 200, "abc").newBuilder().body(object : okhttp3.ResponseBody() {
                    override fun contentLength() = 6L
                    override fun contentType(): okhttp3.MediaType? = null
                    override fun source() = okio.Buffer().writeUtf8("abc")
                }).build()
            } else {
                assertEquals("bytes=3-", request.header("Range"))
                assertEquals("\"" + release.sha256 + "\"", request.header("If-Range"))
                reply(request, 206, "def", "bytes 3-5/6")
            }
        }
        val progress = mutableListOf<Float>()
        t.receive(release, file) { progress.add(it) }
        assertEquals("abcdef", file.readText())
        assertEquals(listOf(0.5f, 1f), progress)
        assertEquals(2, attempts)
    }

    @Test fun serverIgnoringRangeRestartsWithoutAppending() = runBlocking {
        val file = temp.newFile().apply { writeText("xyz") }
        transfer { reply(it, 200, "abcdef") }.receive(release, file) {}
        assertEquals("abcdef", file.readText())
    }

    @Test fun outOfBoundsRangeRetriesFromZero() = runBlocking {
        val file = temp.newFile().apply { writeText("abc") }
        transfer {
            if (it.header("Range") == null) reply(it, 200, "abcdef") else reply(it, 416, "")
        }.receive(release, file) {}
        assertEquals("abcdef", file.readText())
    }

    @Test fun badContentRangeCannotCorruptSavedPrefix() = runBlocking {
        val file = temp.newFile().apply { writeText("abc") }
        val t = transfer { reply(it, 206, "xyz", "bytes 1-3/6") }
        assertTrue(runCatching { t.receive(release, file) {} }.exceptionOrNull() is IllegalStateException)
        assertEquals("abc", file.readText())
    }

    @Test fun offlineRetriesAreBoundedAndCanResumeOnNextLaunch() = runBlocking {
        val file = temp.newFile().apply { writeText("abc") }
        var attempts = 0
        val t = transfer { attempts++; throw java.net.SocketTimeoutException() }
        assertTrue(runCatching { t.receive(release, file) {} }.exceptionOrNull() is IOException)
        assertEquals(3, attempts)
        assertEquals("abc", file.readText())
        transfer { reply(it, 206, "def", "bytes 3-5/6") }.receive(release, file) {}
        assertEquals("abcdef", file.readText())
    }
}
