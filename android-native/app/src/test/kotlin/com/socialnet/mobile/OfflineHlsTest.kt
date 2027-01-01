package com.socialnet.mobile

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class OfflineHlsTest {
    @get:Rule val files = TemporaryFolder()
    private val source = "https://music.example/album/index.m3u8".toHttpUrl()
    private val requests = mutableListOf<Request>()
    private val progress = mutableListOf<Int>()
    private val folder get() = File(files.root, "track.part")

    private fun Request.reply(text: String, status: Int = 200, extra: Pair<String, String>? = null) =
        Response.Builder().protocol(Protocol.HTTP_1_1).request(this).code(status).message("fixture")
            .apply { extra?.let { header(it.first, it.second) } }.body(text.toResponseBody()).build()

    private suspend fun save(replies: (Request) -> Response) {
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            requests += chain.request()
            replies(chain.request())
        }.build()
        OfflineHls(client, { refresh -> mapOf("X-Test" to if (refresh) "refreshed" else "initial") }, {})
            .save(source, folder) { progress += it }
    }

    private fun playlist(segment: String) = "#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\n$segment\n#EXT-X-ENDLIST\n"

    @Test fun masterChoosesAudioAndPacksSeparateRangesForOfflineSeeking() = runBlocking {
        save { req ->
            when (req.url.encodedPath) {
                "/album/index.m3u8" -> req.reply("""#EXTM3U
                    |#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Music",DEFAULT=YES,URI="audio/song.m3u8"
                    |#EXT-X-STREAM-INF:BANDWIDTH=1000000,AUDIO="a"
                    |video.m3u8""".trimMargin())
                "/album/audio/song.m3u8" -> req.reply("""#EXTM3U
                    |#EXT-X-MAP:URI="init.mp4?ticket=private"
                    |#EXTINF:1.75,part one
                    |../first.m4s
                    |#EXT-X-DISCONTINUITY
                    |#EXTINF:2,
                    |/last.m4s
                    |#EXT-X-ENDLIST""".trimMargin())
                "/album/audio/init.mp4" -> req.reply("init")
                "/album/first.m4s" -> req.reply("AAA")
                "/last.m4s" -> req.reply("ZZZZZ")
                else -> error("Unexpected route")
            }
        }
        assertEquals("initAAAZZZZZ", File(folder, "media.bin").readText())
        val local = File(folder, "index.m3u8").readText()
        assertTrue(local.contains("#EXT-X-MAP:URI=\"media.bin\",BYTERANGE=\"4@0\""))
        assertTrue(local.contains("#EXT-X-BYTERANGE:3@4\nmedia.bin\n#EXT-X-DISCONTINUITY"))
        assertTrue(local.contains("#EXT-X-BYTERANGE:5@7\nmedia.bin\n#EXT-X-ENDLIST"))
        assertFalse(local.contains("private") || local.contains("http") || local.contains("m4s"))
        assertTrue(requests.all { it.header("X-Test") == "initial" })
        assertEquals(listOf(33, 66, 99), progress)
    }

    @Test fun handlesSourceRangesAndRefreshesAfter401() = runBlocking {
        save { req ->
            if (req.url == source) req.reply("""#EXTM3U
                |#EXTINF:4,
                |#EXT-X-BYTERANGE:3@7
                |audio.mp4
                |#EXTINF:4,
                |#EXT-X-BYTERANGE:2
                |audio.mp4
                |#EXT-X-ENDLIST""".trimMargin())
            else when (req.header("Range")) {
                "bytes=7-9" -> if (req.header("X-Test") == "initial") req.reply("", 401)
                    else req.reply("abc", 206, "Content-Range" to "bytes 7-9/12")
                "bytes=10-11" -> req.reply("de", 206, "Content-Range" to "bytes 10-11/12")
                else -> error("Missing byte range")
            }
        }
        assertEquals("abcde", File(folder, "media.bin").readText())
        assertEquals(4, requests.size)
    }

    @Test fun rejectsLiveEncryptedMalformedAndForeignMediaBeforeFetchingSegments() = runBlocking {
        for (bad in listOf(
            playlist("a.ts").substringBefore("#EXT-X-ENDLIST"),
            playlist("#EXT-X-KEY:METHOD=AES-128,URI=\"key\"\na.ts"),
            playlist("#EXT-X-MAP:URI=\"//other.example/init\"\na.ts"),
            playlist("https://music.example:9000/audio"),
            playlist("//other.example/a.aac"), playlist("http://music.example/a.aac"),
            playlist("file:///sdcard/a.ts"), playlist("#EXT-X-GAP\na.ts"),
            playlist("#EXT-X-BYTERANGE:52428801@0\na.ts"),
            "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000\n//other.example/audio.m3u8",
            "#EXTM3U\n#EXT-X-ENDLIST", "<html>not a playlist</html>"
        )) {
            requests.clear()
            assertTrue(runCatching { save { it.reply(bad) } }.isFailure)
            assertEquals(listOf(source), requests.map { it.url })
            assertFalse(File(folder, "index.m3u8").exists())
        }
    }

    @Test fun redirectsDoNotFollowAndNoPartialIndexIsPublished() = runBlocking {
        val failure = runCatching {
            save { if (it.url == source) it.reply(playlist("song.ts"))
                else it.reply("", 302, "Location" to "https://foreign.example/song") }
        }.exceptionOrNull()
        assertEquals(302, (failure as ApiFailure).status)
        assertTrue(requests.all { it.url.host == source.host })
        assertFalse(File(folder, "index.m3u8").exists())
    }

    @Test fun cancellationAbortsBlockedRequest() = runBlocking {
        val started = CountDownLatch(1)
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            started.countDown()
            while (!chain.call().isCanceled()) Thread.sleep(10)
            throw java.io.IOException("Cancelled")
        }.build()
        val job = launch(Dispatchers.IO) {
            try {
                OfflineHls(client, { emptyMap() }, {}).save(source, folder) {}
            } catch (_: java.io.IOException) { }
        }
        assertTrue(started.await(5, TimeUnit.SECONDS))
        withTimeout(5000) { job.cancelAndJoin() }
        assertTrue(job.isCancelled)
        assertFalse(folder.exists())
    }

    @Test fun resumesOnlyWholeSegmentsAndRejectsAChangedPlaylist() = runBlocking {
        val manifest = playlist("part-a.ts?ticket=private\n#EXTINF:4,\npart-b.ts")
        suspend fun interruptAfterFirst() {
            val interrupted = runCatching {
                save { req ->
                    when (req.url.encodedPath) {
                        "/album/index.m3u8" -> req.reply(manifest)
                        "/album/part-a.ts" -> req.reply("AAA")
                        else -> throw java.io.IOException("paused")
                    }
                }
            }
            assertTrue(interrupted.exceptionOrNull() is java.io.IOException)
            assertFalse(File(folder, "resume").readText().contains("private"))
            File(folder, "media.bin").appendText("partial bytes")
        }
        interruptAfterFirst()
        save { req ->
            when (req.url.encodedPath) {
                "/album/index.m3u8" -> req.reply(manifest)
                "/album/part-b.ts" -> req.reply("BBB")
                else -> error("already downloaded")
            }
        }
        assertEquals("AAABBB", File(folder, "media.bin").readText())
        assertFalse(File(folder, "resume").exists())
        assertTrue(folder.deleteRecursively())
        interruptAfterFirst()
        save { req ->
            if (req.url == source) req.reply(playlist("new.ts")) else req.reply("CCC")
        }
        assertEquals("CCC", File(folder, "media.bin").readText())
    }
}
