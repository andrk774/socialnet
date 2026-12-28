package com.socialnet.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CloudBoxDraftTest {
    private val url = "https://cloud.mangoecosystem.ru/s/0123456789_-abcdef"

    @Test fun appendsToTheCurrentDraftOnlyIfItFits() {
        assertEquals(url, cloudBoxDraft("", " $url "))
        assertEquals("текст\n$url", cloudBoxDraft("текст", url))
        assertEquals(4000, cloudBoxDraft("x".repeat(3999 - url.length), url)?.length)
        assertNull(cloudBoxDraft("x".repeat(4000 - url.length), url))
    }

    @Test fun rejectsLoginUrlsAndNonCanonicalShares() {
        listOf(
            CLOUD_BOX_ORIGIN, "$CLOUD_BOX_ORIGIN/login", "$CLOUD_BOX_ORIGIN/s/short",
            "$url#password", "$url?token=test", "$url\ntext", url.replace("https:", "http:"),
            url.replace("cloud.", "other."), url.replace("cloud.", "user@cloud.")
        ).forEach { assertNull(cloudBoxDraft("draft", it)) }
    }
}
