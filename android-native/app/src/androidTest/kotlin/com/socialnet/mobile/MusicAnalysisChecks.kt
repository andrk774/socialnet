package com.socialnet.mobile

import android.app.Instrumentation
import android.media.MediaPlayer
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.*
import kotlin.math.*

/** Real decoder/output + production FFT capture. No microphone or network. */
fun verifyMusicAnalysis(instrumentation:Instrumentation):String {
 val context=instrumentation.targetContext
 val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
 val frame=AtomicReference(MusicSpectrum());val status=AtomicReference("")
 val analysis=MusicAudioAnalysis(context,scope){f,s->frame.set(f);status.set(s)}
 val files=mutableListOf<File>();var player:MediaPlayer?=null
 fun tone(hz:Double):MusicSpectrum {
  val rate=48000;val samples=rate*3;val data=ByteBuffer.allocate(44+samples*2).order(ByteOrder.LITTLE_ENDIAN)
  data.put("RIFF".toByteArray()).putInt(36+samples*2).put("WAVEfmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate*2).putShort(2).putShort(16).put("data".toByteArray()).putInt(samples*2)
  repeat(samples){i->data.putShort((sin(2*PI*hz*i/rate)*16000).toInt().toShort())}
  val file=File.createTempFile("spectrum-", ".wav",context.cacheDir);files.add(file);file.writeBytes(data.array())
  instrumentation.runOnMainSync{analysis.stop();player?.release();player=MediaPlayer().apply{setDataSource(file.path);prepare();isLooping=true;setVolume(.15f,.15f);start()};analysis.start(player!!.audioSessionId)}
  repeat(50){Thread.sleep(50);if(frame.get().bands.max()>.05f)return frame.get()}
  error("No real FFT data: ${status.get()}")
 }
 try {
  val bass=tone(94.0);Thread.sleep(200)
  val bassFrame=frame.get()
  val treble=tone(4000.0);Thread.sleep(200)
  val trebleFrame=frame.get()
  check(bassFrame.bass>trebleFrame.bass+.005f){"Bass was not separated: ${bassFrame.bass} vs ${trebleFrame.bass}"}
  check(bass.bands.indexOf(bass.bands.max())<treble.bands.indexOf(treble.bands.max())){"FFT peak did not follow frequency"}
  instrumentation.runOnMainSync{player?.pause();analysis.stop("Анализ приостановлен")}
  Thread.sleep(250);check(frame.get()==MusicSpectrum()){"Stale capture after pause"}
  instrumentation.runOnMainSync{analysis.start(0)};check(frame.get()==MusicSpectrum()){"Global mix captured"}
  return "PASS: Galaxy real MediaPlayer FFT; 94 Hz bass vs 4 kHz treble; own audio session; pause clears data; session zero rejected.\n"
 } finally {instrumentation.runOnMainSync{analysis.stop();player?.release()};scope.cancel();files.forEach{it.delete()}}
}
