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
}
