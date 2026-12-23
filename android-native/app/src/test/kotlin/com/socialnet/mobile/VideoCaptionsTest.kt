package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class VideoCaptionsTest {
    @Test fun multiplexedCuesSurviveSeekingAndEndExactly() {
        val cues = videoCues("""WEBVTT

first cue
00:00:02.000 --> 00:00:02.500 line:90%
<i>один</i> &amp; два

00:01.000 --> 00:03.000
Строка 1
Строка 2

NOTE comment
00:00:01.000 --> 00:00:40.000
Hidden

00:04.000 --> 00:04.000
Ignore
""")
        assertEquals(2, cues.size)
        assertEquals("Строка 1\nСтрока 2\nодин & два", cues.captionAt(2000))
        assertEquals("Строка 1\nСтрока 2", cues.captionAt(2500))
        assertEquals("", cues.captionAt(3000))
        assertEquals("", cues.captionAt(999))
        assertEquals("Строка 1\nСтрока 2", cues.captionAt(1000))
    }
    @Test fun handlesEscapedAutomaticTranscriptAndWindowsLineBreaks() {
        val cues = videoCues("\uFEFFWEBVTT\r\n\r\n01:02:03.040 --> 01:02:04.500\r\n&#34;слово&#34; &lt;1&gt;\r\n")
        assertEquals(listOf(VideoCue(3723040, 3724500, "\"слово\" <1>")), cues)
    }
    @Test fun malformedOrLargeFilesHaveNoCues() {
        assertTrue(videoCues("00:00.000 --> 00:02.000\ntext").isEmpty())
        assertTrue(videoCues("WEBVTT\n\n00:60.000 --> 01:02.000\ninvalid").isEmpty())
        assertTrue(videoCues("WEBVTT\n\n00:01.000 --> 01:02.000\n"+"a".repeat(200_001)).isEmpty())
    }
    @Test fun serverCuesOverrideGuessesAndBadTimestampsFallBack() {
        val supplied = listOf(LyricCue(1000,"Первая"), LyricCue(3000,"Вторая"))
        val real = karaoke("Первая\nВторая", 6000, supplied)
        assertFalse(real.estimatedLines)
        assertEquals(supplied, real.lines)
        assertTrue(karaoke("Первая\nВторая", 6000, supplied.reversed()).estimatedLines)
        assertTrue(karaoke("Первая\nВторая", 6000, listOf(LyricCue(9000, "late"))).estimatedLines)
        assertEquals(listOf(LyricCue(2000, "LRC")), karaoke("[00:02]LRC", 6000, emptyList()).lines)
    }
}
