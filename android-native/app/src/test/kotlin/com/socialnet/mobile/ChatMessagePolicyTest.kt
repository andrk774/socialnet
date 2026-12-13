package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class ChatMessagePolicyTest {
    private val first=Line(10,"first","")
    private val second=Line(12,"second","",mine=true)
    private val file=Line(17,"","",files=listOf("a.pdf" to "/doc"))
    private val deleted=second.copy(id=18,deleted=true)
    private val encrypted=first.copy(id=19,encrypted=true)

    @Test fun quickPickerAndToggling() {
        assertEquals(listOf("❤️","🔥","😂","👍","💩"),quickReactions)
        assertEquals("💩",reactionChange(null,"💩"))
        assertEquals("🔥",reactionChange("💩","🔥"))
        assertNull(reactionChange("🔥","🔥"))
        assertThrows(IllegalArgumentException::class.java){reactionChange(null,"x")}
    }
    @Test fun orderAndCapacityAreCheckedBeforeQueueing() {
        assertEquals(listOf(first,second,file),forwardBatch(listOf(file,second,first,file),97))
        assertThrows(IllegalArgumentException::class.java){forwardBatch(listOf(first,file),99)}
        assertThrows(IllegalArgumentException::class.java){forwardBatch(emptyList(),0)}
    }
    @Test fun unsupportedRowsRejectTheWholeBatch() {
        for(invalid in listOf(deleted,encrypted,first.copy(id=15,service=true))) {
            assertFalse(invalid.canQuote())
            assertThrows(IllegalArgumentException::class.java){forwardBatch(listOf(second,invalid),0)}
        }
        assertTrue(file.canForward())
        assertFalse(file.copy(files=emptyList()).canForward())
    }
    @Test fun onlyAuthorsCanDeleteEverySelectedMessage() {
        assertTrue(listOf(second,second.copy(id=13)).canDeleteTogether())
        assertFalse(listOf(first,second).canDeleteTogether())
        assertFalse(listOf(second,deleted).canDeleteTogether())
        assertFalse(emptyList<Line>().canDeleteTogether())
        assertEquals(listOf(first,second),pickedLines(listOf(second,deleted,first),setOf(18,12,10)))
    }
    @Test fun firstUnreadDoesNotMoveWhenNewMessagesArrive() {
        val chat=Chat(1,"","",2,firstUnreadId=10,latestId=17)
        assertEquals(10L,unreadBoundary(chat,listOf(second,file)))
        assertEquals(10L,unreadBoundary(chat,listOf(first,second,file,first.copy(id=30))))
        assertNull(unreadBoundary(chat.copy(unread=0),listOf(first)))
    }
    @Test fun fallbackNeedsTheFullUnreadWindow() {
        val chat=Chat(1,"","",2,latestId=17)
        assertNull(unreadBoundary(chat,listOf(second,file)))
        assertEquals(10L,unreadBoundary(chat,listOf(first,second,file,deleted,first.copy(id=20))))
    }
}
