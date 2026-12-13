package com.socialnet.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class MusicMixTest {
    private val mine = listOf("first", "second", "first", "hidden")
    private val ranked = listOf("hidden", "first", "third", "third", "", "fourth")
    private fun mix(mode: MixMode) = mixPool(mine, ranked, setOf("hidden"), mode) { it }

    @Test fun blendIsUniqueAndUsesTheLibraryCopyFirst() {
        assertEquals(listOf("first", "second", "third", "fourth"), mix(MixMode.BLEND))
    }
    @Test fun savedExcludesHiddenTracksAndAllRecommendations() {
        assertEquals(listOf("first", "second"), mix(MixMode.SAVED))
    }
    @Test fun discoveriesDoNotFallBackToSavedTracks() {
        assertEquals(listOf("third", "fourth"), mix(MixMode.DISCOVER))
        assertEquals(emptyList<String>(), mixPool(mine, mine, emptySet(), MixMode.DISCOVER) { it })
    }
    @Test fun newListenersCanStartWithRankedTracks() {
        val catalog = (1..60).map { it.toString() }
        assertEquals(catalog.take(30), mixPool(emptyList(), catalog, emptySet(), MixMode.BLEND) { it })
    }
}
