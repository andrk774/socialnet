package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class PlayerGestureSafetyTest {
    @Test fun systemEdgesAndVerySmallSurfacesAreNotCaptured() {
        assertTrue(playerGestureStartAllowed(180f,400f,360f,800f,24f))
        assertFalse(playerGestureStartAllowed(2f,400f,360f,800f,24f))
        assertFalse(playerGestureStartAllowed(358f,400f,360f,800f,24f))
        assertFalse(playerGestureStartAllowed(180f,790f,360f,800f,24f))
        assertFalse(playerGestureStartAllowed(180f,4f,360f,800f,24f))
        assertFalse(playerGestureStartAllowed(20f,20f,40f,40f,24f))
    }
}
