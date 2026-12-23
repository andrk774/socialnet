package com.socialnet.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class MusicInsightsRankingTest {
    private data class Track(val id: String, val artist: String, val saved: Boolean = false)
    private fun suggest(
        catalog: List<Track>,
        mine: List<Track> = emptyList(),
        recent: List<Track> = emptyList(),
        follows: Set<String> = emptySet(),
        genres: Map<String, String> = emptyMap(),
        hidden: Set<String> = emptySet()
    ) = musicSuggestions(catalog, mine, recent, follows, genres, hidden, "me:today",
        Track::id, Track::artist, Track::saved)

    @Test fun activityAndSubscriptionsRankNewSongsAboveReplays() {
        val saved = Track("s", "One")
        val heard = Track("h", "TWO")
        val next = Track("n", "two feat. Guest")
        val followed = Track("f", "Three")
        val result = suggest(listOf(saved, heard, followed, next), listOf(saved), listOf(heard), setOf("three"))
        assertEquals(listOf(followed, next), result.forYou.take(2))
        assertEquals(listOf(followed, next), result.discoveries)
    }

    @Test fun hiddenIdsNeverContributeAndDuplicateCatalogRowsAreIgnored() {
        val hidden = Track("h", "Hidden")
        val match = Track("m", "Other")
        val other = Track("o", "Hidden")
        val result = suggest(listOf(hidden, other, match, match, Track("", "Wrong")),
            listOf(Track("s", "Saved")), listOf(hidden), genres = mapOf("s" to "Рок", "m" to "Рок"),
            hidden = setOf("h"))
        assertEquals(listOf(match, other), result.forYou)
        assertEquals(result.forYou, result.discoveries)
    }

    @Test fun discoveryChecksServerSavedStateEvenBeforeLibraryPaginationCompletes() {
        val catalog = listOf(Track("saved", "Artist", true), Track("new", "Artist"))
        assertEquals(catalog.drop(1), suggest(catalog).discoveries)
        assertEquals(suggest(catalog), suggest(catalog.reversed()))
    }
}
