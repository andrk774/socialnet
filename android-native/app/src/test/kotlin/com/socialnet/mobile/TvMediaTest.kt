package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class TvMediaTest {
    private val base = "https://social.example/"
    private val id = "e76d8374-e77e-48ec-9e08-25deb6899665"
    private val audio = "/audio/$id.mp3"
    private val video = "/video/$id"

    @Test fun canonicalRoutesPreserveServerAndFormats() {
        val music = tvMedia(base, audio, " Трек ", " Исполнитель ")!!
        assertEquals("https://social.example$audio", music.url)
        assertTrue(music.music)
        assertEquals("Трек", music.title)
        assertEquals("Исполнитель", music.artist)
        assertEquals("video/mp4", tvMedia(base, "https://social.example$video/720p.mp4", "")?.mime)
        assertEquals("https://social.example:8443$video/360p.mp4",
            tvMedia("https://social.example:8443/", "$video/360p.mp4", "")?.url)
        assertEquals("application/vnd.apple.mpegurl", tvMedia(base, "$video/master.m3u8", "")?.mime)
    }

    @Test fun localFilesPrivateRoutesAndUnknownSourcesStayOnPhone() {
        for (raw in listOf("", "null", "/voice/$id.mp3", "/api/v1/videos/$id", "/audio/local.mp3",
            "content://media$audio", "file://$audio", "https://elsewhere.example$audio",
            "https://social.example:8080$audio", "https://user@social.example$audio",
            "//social.example$audio", "/path/..$audio", "$audio?key=value", "$audio#fragment",
            "$video/unknown.mp4", "$video/360p_0001.ts", "$video/master.m3u8?query",
            "https:malformed", "$audio\\junk")) {
            assertNull(raw, tvMedia(base, raw, ""))
        }
        assertNull(tvMedia("http://social.example/", audio, ""))
    }

    @Test fun transportDoesNotReplayAtTheEndOrOverflowLocalTime() {
        assertEquals(12345L, tvStart(12345L, 30000L))
        assertEquals(12345L, tvStart(12345L, 0L))
        assertEquals(0L, tvStart(-1, 600L))
        assertEquals(0L, tvStart(29900L, 30000L))
        assertEquals(Int.MAX_VALUE, tvReturnPosition(Long.MAX_VALUE))
        assertEquals(0, tvReturnPosition(-1))
    }
}
