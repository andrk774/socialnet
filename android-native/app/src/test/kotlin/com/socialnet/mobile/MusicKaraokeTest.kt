package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicKaraokeTest {
    @Test fun plainTimingIsLocalAndTracksPlayback() {
        val raw = "Раз два\n\nТри"
        val result = karaoke(raw, 9000)
        assertTrue(result.estimatedLines)
        assertTrue(result.estimatedWords)
        assertEquals(listOf(LyricCue(0,"Раз два"), LyricCue(6000,"Три")), result.lines)
        assertEquals(0..2, result.words.first().activeWord(0)?.chars)
        assertEquals(4..6, result.words.first().activeWord(3000)?.chars)
        assertEquals(0..2, result.words.first().activeWord(2999)?.chars)
        assertNull(result.words.first().activeWord(6000))
        assertNull(result.words.last().activeWord(9000))
        assertTrue(lyricCues(raw).isEmpty())
        assertTrue(karaoke(raw, 0).lines.isEmpty())
    }

    @Test fun plainTextWithPartialOrInvalidTimingStaysVerbatim() {
        for (raw in listOf("A\n[00:05]B", "[01:73]X", "[offset:200]\nB", "", "  \n", "[00:01]")) {
            assertTrue(karaoke(raw, 15000).lines.isEmpty())
        }
    }

    @Test fun lrcKeepsLineStampsAndBreaks() {
        val result = karaoke("[00:04.0][00:01]вот тут\n[00:03]\n[00:06]да", 8000)
        assertFalse(result.estimatedLines)
        assertTrue(result.estimatedWords)
        assertEquals(listOf(1000, 3000, 4000, 6000), result.lines.map { it.ms })
        assertEquals(2000, result.words.first().last().ms)
        assertNull(result.words.first().activeWord(3000))
        assertTrue(result.words[1].isEmpty())
        assertEquals(5000, result.words[2].last().ms)
    }

    @Test fun enhancedLrcUsesAbsoluteWordTimesOffsetsAndEndTags() {
        val result = karaoke("[offset:+200]\n[00:01]<00:01.20>Солнце <00:03.456>встаёт<00:04>", 8000)
        assertFalse(result.estimatedLines)
        assertFalse(result.estimatedWords)
        assertEquals(LyricCue(800,"Солнце встаёт"), result.lines.single())
        val words = result.words.single()
        assertNull(words.activeWord(999))
        assertEquals(0..5, words.activeWord(1000)?.chars)
        assertEquals(7..12, words.activeWord(3256)?.chars)
        assertNull(words.activeWord(3800))
    }

    @Test fun invalidWordOrderFallsBackToEstimatedSpansWithUnicodeOffsets() {
        val result = karaoke("[00:01]<00:04>😃  <00:02>да", 5000)
        assertTrue(result.estimatedWords)
        assertEquals("😃  да", result.lines.single().line)
        assertEquals(0..1, result.words.single().activeWord(1000)?.chars)
        assertEquals(4..5, result.words.single().activeWord(3000)?.chars)
    }
}
