package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicSurfacesTest {
    @Test fun browserPaginationToleratesUnpagedAndOverflowingClients() {
        val rows = listOf(1, 2, 3, 4, 5)
        assertEquals(rows, carPage(rows, 0, Int.MAX_VALUE))
        assertEquals(listOf(5), carPage(rows, 2, 2))
        assertTrue(carPage(rows, Int.MAX_VALUE, Int.MAX_VALUE).isEmpty())
        assertTrue(carPage(rows, -1, 1).isEmpty())
        assertTrue(carPage(rows, 1, 0).isEmpty())
    }

    @Test fun voiceTermsMatchAcrossArtistAndTitle() {
        assertTrue(carMatches("  Весна   джаз ", "Ночной Джаз", "ВЕСНА"))
        assertTrue(carMatches("", "Ночной Джаз", "Весна"))
        assertFalse(carMatches("весна рок", "Ночной Джаз", "Весна"))
    }

    @Test fun trackResolutionUsesStableIdsAndPreservesDuplicates() {
        val ids = listOf("one", "two", "one")
        assertEquals(2, carTrackIndex(ids, "one", 2))
        assertEquals(1, carTrackIndex(ids, "two", 0))
        assertEquals(-1, carTrackIndex(ids, "removed", 1))
        assertEquals(-1, carTrackIndex(ids, "", 1))
    }

    @Test fun coverMovementStaysBounded() {
        assertEquals(1f, musicCoverScale(0f, 0f), .0001f)
        assertEquals(1f, musicCoverScale(-1f, -2f), .0001f)
        assertEquals(1.044f, musicCoverScale(2f, 3f), .0001f)
        assertTrue(musicCoverScale(.4f, .75f) > musicCoverScale(.4f, 0f))
    }

    @Test fun compactWidgetReservesRoomForTransport() {
        assertFalse(widgetShowsCover(160))
        assertTrue(widgetShowsCover(250))
        assertFalse(widgetShowsCover(250, compact = true))
        assertTrue(widgetShowsCover(320, compact = true))
    }
}
