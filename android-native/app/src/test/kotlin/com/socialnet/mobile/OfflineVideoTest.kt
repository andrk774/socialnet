package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class OfflineVideoTest {
    @get:Rule val temp = TemporaryFolder()
    private val id = "504c2af5-25fa-40d0-8c35-f93611ea5227"

    @Test fun acceptsOnlyThisVideoAndAnMp4Rendition() {
        assertTrue(downloadableVideo(id, "/video/$id/720p.mp4"))
        assertTrue(downloadableVideo(id, "/video/$id/360p.mp4"))
        assertFalse(downloadableVideo(id, "/video/$id/master.m3u8"))
        assertFalse(downloadableVideo(id, "/video/$id/../720p.mp4"))
        assertFalse(downloadableVideo(id, "/video/other/720p.mp4"))
        assertFalse(downloadableVideo(id, "https://example.com/video/$id/720p.mp4"))
        assertNull(videoKey("../"))
        assertNull(videoKey("1-1-1-1-1"))
    }
    @Test fun incompleteOrMissingFilesAreNotPlayable() {
        val clip = temp.newFile()
        assertFalse(completeVideo(clip, 0))
        clip.writeBytes(ByteArray(1024))
        assertFalse(completeVideo(clip, 1025))
        assertFalse(completeVideo(clip, 1023))
        assertTrue(completeVideo(clip, 1024))
        assertTrue(clip.delete())
        assertFalse(completeVideo(clip, 1024))
    }
}
