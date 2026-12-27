package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class PlayerAnimationTest {
 @Test fun unsetStyleAnimatesButUserChoiceSurvivesAnUpdate() {
  assertEquals("wave",playerStyle(null))
  assertEquals("wave",playerStyle("unknown"))
  listOf("line","wave","spectrum","pulse","gradient","glow").forEach { assertEquals(it,playerStyle(it)) }
 }
 @Test fun missingAudioCaptureDoesNotFreezePlaybackVisuals() {
  assertNull(playbackSignal(false,MusicSpectrum()))
  assertNull(playbackSignal(true,MusicSpectrum()))
  assertNull(playbackSignal(true,MusicSpectrumAnalyzer().analyze(ByteArray(0),48000,200)))
 }
 @Test fun actualSilenceRemainsSilent() {
  val silent=MusicSpectrumAnalyzer().analyze(ByteArray(512),48000,200)
  assertSame(silent,playbackSignal(true,silent))
  assertNull(playbackSignal(false,silent))
  assertTrue(silent.bands.all { it==0f })
 }
 @Test fun pauseKeepsLastMeasuredBarsAndSilenceEvenAfterRepeatedStops() {
     val frame = MusicSpectrumAnalyzer().analyze(ByteArray(1024).apply { this[6] = 48 }, 48000, 0L)
     assertTrue(frame.bands.any { it > 0f })
     val paused = requireNotNull(pausedSpectrum(true, false, frame))
     assertSame(frame, paused)
     assertSame(frame, pausedSpectrum(true, false, paused))
     val silent = MusicSpectrumAnalyzer().analyze(ByteArray(1024), 48000, 0L)
     assertSame(silent, pausedSpectrum(true, false, silent))
 }

 @Test fun noFrozenFrameAfterSeekTrackChangeOrDisablingAnalysis() {
     val frame = MusicSpectrum(measured = true)
     assertNull(pausedSpectrum(false, false, frame))
     assertNull(pausedSpectrum(true, true, frame))
     // A direct analyzer stop before seeking or changing tracks publishes an empty frame.
     assertNull(pausedSpectrum(true, false, MusicSpectrum()))
 }
}
