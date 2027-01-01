package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class ChatEnhancementsTest {
    @Test fun groupControlsRequireCurrentRightsAndRespectManagedMembership() {
        val owner = GroupPermissions("owner", false)
        val admin = GroupPermissions("admin", false)
        assertTrue(owner.invite && admin.invite)
        assertTrue(owner.changeRole("member") && owner.changeRole("admin"))
        assertFalse(owner.remove("owner"))
        assertTrue(admin.remove("member"))
        assertFalse(admin.remove("admin"))
        assertFalse(admin.changeRole("member"))
        for (rights in listOf(GroupPermissions("member", false), GroupPermissions("other", false), GroupPermissions("owner", true))) {
            assertFalse(rights.invite)
            assertFalse(rights.remove("member"))
            assertFalse(rights.changeRole("admin"))
        }
    }

    private fun returned(selection: CloudBoxSelection): String {
        val nonce = selection.startUrl.substringAfterLast('/')
        return "https://social.mangoecosystem.ru/?cloudbox=return#$nonce/0123456789_-abcdef"
    }

    @Test fun cloudBoxOnlyAcceptsOneReturnForTheCurrentDraft() {
        val request = CloudBoxSelection(1000)
        assertTrue(request.startUrl.startsWith("$CLOUD_BOX_ORIGIN/?chat=1#/chat-share/socialnet/"))
        val url = returned(request)
        listOf(returned(CloudBoxSelection(1000)), url.replace("https:", "http:"), url.replace("social.", "example."),
            "$url?password=x", "$url#token", url.dropLast(8)).forEach { assertNull(request.consume(it, 1100)) }
        assertEquals("$CLOUD_BOX_ORIGIN/s/0123456789_-abcdef", request.consume(url, 1100))
        assertNull(request.consume(url, 1200))
    }

    @Test fun cloudBoxRejectsExpiredAndCancelledPickers() {
        val cancelled = CloudBoxSelection(1000)
        cancelled.cancel()
        assertNull(cancelled.consume(returned(cancelled), 1001))
        val expired = CloudBoxSelection(1000)
        assertNull(expired.consume(returned(expired), 1000 + 30 * 60_000L))
    }

    @Test fun mixedAlbumPreservesPositionsAndSupportsOldGroupedRows() {
        val line = Line(15L, "", "", files = listOf("a" to "file"), photos = listOf("first", "second"),
            attachmentKinds = listOf("photo", "document", "photo"))
        assertEquals(listOf(AlbumKind.PHOTO to 0, AlbumKind.FILE to 0, AlbumKind.PHOTO to 1), albumOrder(line))
        assertEquals(listOf(AlbumKind.PHOTO to 0, AlbumKind.PHOTO to 1, AlbumKind.FILE to 0),
            albumOrder(line.copy(attachmentKinds = emptyList())))
    }
}
