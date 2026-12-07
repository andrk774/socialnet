package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicSpectrumTest {
    private fun tone(bin:Int,value:Int=100)=ByteArray(1024).also{it[bin*2]=value.toByte()}
    @Test fun silenceHasNoSpectrumOrInventedTempo() {
        val analyzer=MusicSpectrumAnalyzer()
        repeat(200){i->val f=analyzer.analyze(ByteArray(1024),48000,i*50L);assertEquals(0f,f.bass);assertEquals(0f,f.beat);assertNull(f.bpm);assertTrue(f.bands.all{it==0f})}
    }
    @Test fun bassAndTrebleAreSeparatedAndComplexValuesAreSigned() {
        val bass=MusicSpectrumAnalyzer().analyze(tone(2),48000,0)
        val treble=MusicSpectrumAnalyzer().analyze(tone(85),48000,0)
        assertTrue(bass.bass>.2f);assertEquals(0f,treble.bass)
        assertTrue(bass.bands.indexOf(bass.bands.max())<treble.bands.indexOf(treble.bands.max()))
        val negative=MusicSpectrumAnalyzer().analyze(tone(2,-100),48000,0)
        assertEquals(bass.bass,negative.bass,.0001f)
        val dc=ByteArray(1024).also{it[0]=127;it[1]=127}
        assertEquals(0f,MusicSpectrumAnalyzer().analyze(dc,48000,0).bass)
    }
    @Test fun steadyToneDoesNotBecomeABeat() {
        val analyzer=MusicSpectrumAnalyzer()
        repeat(200){i->val f=analyzer.analyze(tone(2),48000,i*50L);assertEquals(0f,f.beat);assertNull(f.bpm)}
    }
    @Test fun regularLowFrequencyOnsetsEstimate120BpmThenExpire() {
        val analyzer=MusicSpectrumAnalyzer();var last=MusicSpectrum();var onsets=0
        repeat(180){i->val ms=i*50L;last=analyzer.analyze(if(ms%500L<100)tone(2)else ByteArray(1024),48000,ms);if(last.beat==1f)onsets++}
        assertTrue(onsets>=12);assertEquals(120,last.bpm)
        repeat(70){i->last=analyzer.analyze(ByteArray(1024),48000,9000+i*50L)}
        assertNull(last.bpm);assertEquals(0f,last.bass);assertTrue(last.bands.all{it<.001f})
    }
    @Test fun timestampDiscontinuityAndFormatChangeResetTempo() {
        val analyzer=MusicSpectrumAnalyzer()
        repeat(120){i->analyzer.analyze(if(i%10<2)tone(2)else ByteArray(1024),48000,i*50L)}
        assertNull(analyzer.analyze(tone(2),48000,10).bpm)
        assertNull(analyzer.analyze(tone(2),44100,60).bpm)
        assertNull(analyzer.analyze(tone(2),44100,5000).bpm)
    }
    @Test fun invalidCaptureFailsClosed() {
        assertEquals(MusicSpectrum(),MusicSpectrumAnalyzer().analyze(ByteArray(17),48000,0))
        assertEquals(MusicSpectrum(),MusicSpectrumAnalyzer().analyze(tone(2),0,0))
    }
}
