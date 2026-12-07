package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class PushBindingTest {
    private val event = mapOf("kind" to "socialnet_update", "binding" to "new-binding", "user_id" to "17")
    @Test fun currentAccountReceivesPush() = assertTrue(matchesPushBinding(true, true, "new-binding", "17", event))
    @Test fun logoutAndOptOutRejectInFlightPush() {
        assertFalse(matchesPushBinding(false, true, "new-binding", "17", event))
        assertFalse(matchesPushBinding(true, false, "new-binding", "17", event))
    }
    @Test fun accountSwitchAndOldTokenCannotAlert() {
        assertFalse(matchesPushBinding(true, true, "new-binding", "18", event))
        assertFalse(matchesPushBinding(true, true, "rotated-binding", "17", event))
    }
    @Test fun incompleteRegistrationAndMalformedEventsAreRejected() {
        assertFalse(matchesPushBinding(true, true, null, null, mapOf("kind" to "socialnet_update")))
        assertFalse(matchesPushBinding(true, true, "", "", event))
        assertFalse(matchesPushBinding(true, true, "new-binding", "17", event - "user_id"))
        assertFalse(matchesPushBinding(true, true, "new-binding", "17", event + ("kind" to "unknown")))
    }
}
