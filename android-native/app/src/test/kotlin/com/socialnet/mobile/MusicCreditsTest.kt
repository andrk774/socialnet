package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicCreditsTest {
    @Test fun orderedAndDeduplicated() {
        assertEquals(listOf("Луна", "Север", "Лето"),
            musicArtists("\uFEFFЛуна, Север; Лето , север,,"))
        assertTrue(musicArtists(" , ; \uFEFF ").isEmpty())
    }
    @Test fun collaborationsAppearForEachParticipant() {
        val value = "Луна feat. Север FT Сад"
        for (artist in listOf("Луна", "север", "САД", value)) assertTrue(hasMusicArtist(value, artist))
        assertFalse(hasMusicArtist(value, "Сев"))
        assertFalse(hasMusicArtist("Луна, Северное сияние", "Север"))
    }
    @Test fun avoidSplittingBands() {
        for (s in listOf("AC/DC", "Simon & Garfunkel", "R&B", "Run-DMC", "X Ambassadors"))
            assertEquals(listOf(s), musicArtists(s))
    }
    @Test fun plainLyricsAreNeverTimedImplicitly() {
        for (s in listOf("", "A\n\nB", "[00:20.10]A\nB", "[01:76]A", "[ti:Song]", "[00:04]"))
            assertTrue(lyricCues(s).isEmpty())
    }
    @Test fun lrcHandlesRepeatedLinesAndOffsets() {
        val cues = lyricCues("[ar:Test]\r\n[offset:+120]\n[00:03.4][00:01.02]Chorus\n[00:02.123]Verse")
        assertEquals(listOf(LyricCue(900,"Chorus"), LyricCue(2003,"Verse"), LyricCue(3280,"Chorus")), cues)
    }
    @Test fun seekBackAndPausePreserveTheRightLine() {
        val cues = lyricCues("[00:01]A\n[00:03]B\n[00:03]C\n[00:07]\n[00:08]D")
        assertEquals(-1, cues.activeCue(999))
        assertEquals(1, cues.activeCue(3000))
        assertEquals("B\nC", cues[1].line)
        assertEquals("", cues[cues.activeCue(7200)].line)
        assertEquals(3, cues.activeCue(20000))
        assertEquals(0, cues.activeCue(1500))
    }
}
