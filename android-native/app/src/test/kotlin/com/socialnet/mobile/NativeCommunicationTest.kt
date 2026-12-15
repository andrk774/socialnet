package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class NativeCommunicationTest {
    private val peer = ChatContact(2, "Имя", "person", "")
    private val invite = CallRecord(3, 2, 1, peer, true, "ringing", "")

    @Test fun groupSelectionIsUniqueBoundedAndExcludesSelf() {
        assertEquals(emptyList<ChatContact>(), toggleMember(emptyList(), peer, 2, true))
        val selected = (2L..106L).fold(emptyList<ChatContact>()) { list, id ->
            toggleMember(list, peer.copy(id = id), 1, true)
        }
        assertEquals(100, selected.size)
        assertEquals(99, toggleMember(selected, peer.copy(name = "Новое имя"), 1, true).size)
        assertEquals(listOf(peer), toggleMember(listOf(peer.copy(id = 3)), peer, 1, false))
    }

    @Test fun titleLimitsUseUnicodeCodePoints() {
        val title = "📞".repeat(100)
        assertEquals(title, (title + "x").withinLimit(100))
    }

    @Test fun onlyCurrentCalleeCanReceiveAnUnansweredCall() {
        assertTrue(invite.incoming(1))
        assertFalse(invite.incoming(2))
        assertFalse(invite.copy(caller = 4).incoming(1))
        for (state in listOf("active", "ended", "declined", "missed")) {
            assertFalse(invite.copy(status = state).incoming(1))
        }
        assertTrue(invite.matches(1, 2, true))
        assertFalse(invite.matches(3, 2, true))
        assertFalse(invite.matches(1, 2, false))
        assertTrue(invite.matches(2, 1, false))
    }

    @Test fun missedAndActiveFiltersIgnoreUnrelatedCalls() {
        assertTrue(invite.visible(1, 2))
        val missed = invite.copy(status = "missed")
        assertTrue(missed.visible(1, 1))
        assertFalse(missed.visible(2, 1))
        assertFalse(missed.visible(1, 2))
    }

    @Test fun serverLimitOnSdpIsInBytes() {
        assertTrue(validCallSdp("v=0\r\n" + "x".repeat(63_995)))
        assertFalse(validCallSdp("v=0\r\n" + "я".repeat(32_000)))
        assertFalse(validCallSdp("other"))
    }

    @Test fun callPushRequiresCurrentBindingAndAnExplicitOptIn() {
        val event = mapOf("kind" to "socialnet_call", "binding" to "active", "user_id" to "1")
        assertTrue(matchesPushBinding(true, true, "active", "1", event, "socialnet_call"))
        assertFalse(matchesPushBinding(false, true, "active", "1", event, "socialnet_call"))
        assertFalse(matchesPushBinding(true, false, "active", "1", event, "socialnet_call"))
        assertFalse(matchesPushBinding(true, true, "old", "1", event, "socialnet_call"))
        assertFalse(matchesPushBinding(true, true, "active", "2", event, "socialnet_call"))
        assertFalse(matchesPushBinding(true, true, "active", "1", event))
    }

    @Test fun roomMediaExcludesViewersOtherZonesAndMyOtherDevices() {
        val me = RoomMember(1, "alpha", "Я", 4, false, true, true, false)
        val peer = me.copy(id = 2, client = "beta")
        val roster = listOf(me, peer, peer.copy(id = 3, client = "charlie", viewer = true),
            peer.copy(id = 4, client = "delta", zone = 2), me.copy(client = "echo"))
        assertEquals(listOf(peer), roomPartners(me, roster))
        assertTrue(roomOfferer("alpha", "beta"))
        assertFalse(roomOfferer("beta", "alpha"))
        assertFalse(roomOfferer("alpha", "alpha"))
    }
}
