package com.socialnet.mobile

import android.app.Instrumentation
import androidx.media3.common.Player
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import java.util.Collections
import java.util.concurrent.atomic.AtomicInteger

/** Real Media3 extractors/decoders with deterministic HTTP responses, no production requests. */
internal fun verifyMusicStreaming(i: Instrumentation, music: MusicSession, wav: ByteArray): String {
    fun <T> main(action: () -> T): T {
        var result: Result<T>? = null
        i.runOnMainSync { result = runCatching(action) }; return result!!.getOrThrow()
    }
    fun await(label: String, condition: () -> Boolean) {
        repeat(180) { if (main(condition)) return; Thread.sleep(100) }; error(label)
    }
    val api = MobileSync.get(i.targetContext).api
    val clientField = SocialnetApi::class.java.getDeclaredField("routedClient").apply { isAccessible = true }
    val keyField = SocialnetApi::class.java.getDeclaredField("clientKey").apply { isAccessible = true }
    val tokenField = SocialnetApi::class.java.getDeclaredField("token").apply { isAccessible = true }
    val originalClient = api.networkClient(); val originalKey = keyField.get(api); val originalToken = tokenField.get(api)
    val refreshes = AtomicInteger(); val denied = AtomicInteger()
    val hlsRequests = AtomicInteger()
    val requests = Collections.synchronizedList(mutableListOf<Pair<String, String?>>())
    val aac = i.context.assets.open("media3/silence-20s.aac").use { it.readBytes() }
    val base = BuildConfig.SERVER_URL.trimEnd('/')
    val originalCache = main { music.cacheEnabled }
    val fixtureClient = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor { chain ->
        val req = chain.request(); val path = req.url.encodedPath
        requests.add(req.url.toString() to req.header("Authorization"))
        if (path.endsWith(".m3u8") || path.endsWith(".aac")) hlsRequests.incrementAndGet()
        var status = 200; var type = "audio/wav"; var body = wav
        var location: String? = null
        when {
            path == "/api/v1/auth/refresh" -> {
                refreshes.incrementAndGet(); type = "application/json"; body = "{\"access_token\":\"fixture-fresh\"}".toByteArray()
            }
            path == "/qa/refresh.wav" && req.header("Authorization") != "Bearer fixture-fresh" -> { status = 401; body = byteArrayOf() }
            path == "/qa/denied.wav" -> { denied.incrementAndGet(); status = 401; body = byteArrayOf() }
            path.endsWith(".m3u8") -> {
                type = "application/vnd.apple.mpegurl"
                val source = if (path.contains("foreign")) "https://foreign.invalid/segment.aac" else "segment.aac"
                val segments = "#EXTINF:20.05,\n$source\n".repeat(if (path == "/qa/download.m3u8") 2 else 1)
                body = "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:21\n#EXT-X-MEDIA-SEQUENCE:0\n${segments}#EXT-X-ENDLIST\n".toByteArray()
            }
            path == "/qa/segment.aac" -> { type = "audio/aac"; body = aac }
            path == "/qa/redirect.wav" -> { status = 302; location = "https://foreign.invalid/audio.wav"; body = byteArrayOf() }
            path != "/qa/progressive.wav" && path != "/qa/refresh.wav" -> error("Unexpected network request: $path")
        }
        Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(status).message("fixture")
            .apply { location?.let { header("Location", it) } }.body(body.toResponseBody(type.toMediaType())).build()
    }.build()
    fun start(name: String) {
        val track = JSONObject().put("id", java.util.UUID.randomUUID().toString())
            .put("title", "HTTP fixture").put("artist", "QA").put("url", "$base/qa/$name")
        main { music.start(listOf(track), 0) }
    }
    try {
        clientField.set(api, fixtureClient); keyField.set(api, ""); tokenField.set(api, "fixture-token")
        main { music.changeCacheEnabled(false); music.changeCrossfade(0); music.changeShuffle(false); music.setRepeatMode(Player.REPEAT_MODE_OFF) }
        start("progressive.wav"); await("Progressive HTTP audio") { music.playing && music.duration > 19000 }
        start("audio.m3u8"); await("HLS audio") { music.playing && music.duration > 19000 }
        check(requests.any { it.first.endsWith("segment.aac") && it.second == "Bearer fixture-token" })
        // Open the persisted track from a new store, then seek into the second local byte range.
        val store = main { music.close(); checkNotNull(music.offline) }
        val download = JSONObject().put("id", java.util.UUID.randomUUID().toString())
            .put("title", "Offline HLS").put("artist", "QA").put("url", "$base/qa/download.m3u8")
        try {
            val beforeDownload = hlsRequests.get()
            runBlocking { store.save(download, api) {} }
            check(hlsRequests.get() == beforeDownload + 3)
            val reopened = OfflineMusic(i.targetContext, store.owner)
            val saved = reopened.tracks().single { it.getString("id") == download.getString("id") }
            check(reopened.audio(saved)?.extension == "m3u8")
            check(OfflineMusic(i.targetContext, store.owner + 1).audio(saved) == null)
            val beforePlayback = hlsRequests.get()
            main { music.start(listOf(saved), 0) }
            await("Local HLS AAC") { music.playing && music.duration > 39000 }
            main { music.seek(24000) }
            await("Seek into second offline HLS segment") { music.playing && music.positionMs > 24500 }
            check(hlsRequests.get() == beforePlayback) { "Local HLS playback issued network requests" }
        } finally {
            main { music.close() }
            runBlocking { store.remove(download) }
        }
        check(store.audio(download) == null)
        start("refresh.wav"); await("401 refresh and resume") { refreshes.get() == 1 && music.playing }
        check(requests.any { it.first.endsWith("refresh.wav") && it.second == "Bearer fixture-fresh" })
        val before = refreshes.get()
        start("denied.wav"); await("Repeated 401 must terminate") { music.playbackFailure != null && !music.loading }
        Thread.sleep(700); check(refreshes.get() == before + 1 && denied.get() == 2) { "Authorization retries: refreshes=${refreshes.get()-before}, requests=${denied.get()}" }
        start("foreign.m3u8"); await("Cross-origin HLS segment must be blocked") { music.playbackFailure != null && !music.loading }
        start("redirect.wav"); await("Redirect must not forward credentials") { music.playbackFailure != null && !music.loading }
        check(requests.none { it.first.startsWith("https://foreign.invalid") }) { "Credentials reached a foreign origin" }
        start("progressive.wav"); await("Recovery after failed stream") { music.playing }
        return "PASS Media3 network: progressive WAV; HLS AAC and segment authorization; offline HLS playback and seek; 401 refresh/recovery; bounded repeated 401; blocked cross-origin HLS; redirects disabled; recovery after errors. HTTP responses are fixtures, not a live server.\n"
    } finally {
        main { music.close(); music.changeCacheEnabled(originalCache) }
        clientField.set(api, originalClient); keyField.set(api, originalKey); tokenField.set(api, originalToken)
        fixtureClient.dispatcher.executorService.shutdown(); fixtureClient.connectionPool.evictAll()
    }
}
