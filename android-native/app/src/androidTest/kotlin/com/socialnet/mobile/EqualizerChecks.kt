package com.socialnet.mobile

import android.app.Instrumentation
import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Real audio session / hardware effect readback; no account or network required. */
internal fun verifyEqualizer(i: Instrumentation): String {
    val context=i.targetContext
    val prefs=context.getSharedPreferences("music-player",0)
    val old=prefs.all.filterKeys { it.startsWith("eq-") }
    val file=File.createTempFile("equalizer-check-",".wav",context.cacheDir)
    val rate=44100;val samples=rate*3
    val data=ByteBuffer.allocate(44+samples*2).order(ByteOrder.LITTLE_ENDIAN)
    data.put("RIFF".toByteArray()).putInt(36+samples*2).put("WAVEfmt ".toByteArray()).putInt(16)
        .putShort(1).putShort(1).putInt(rate).putInt(rate*2).putShort(2).putShort(16)
        .put("data".toByteArray()).putInt(samples*2)
    // Silent PCM exercises the audio engine without making noise.
    file.writeBytes(data.array())
    val ctor=MusicSession::class.java.getDeclaredConstructor(Context::class.java).apply { isAccessible=true }
    val attach=MusicSession::class.java.getDeclaredMethod("attachEqualizer",ExoPlayer::class.java).apply { isAccessible=true }
    var session:MusicSession?=null;var restored:MusicSession?=null;var player:ExoPlayer?=null
    fun main(block:()->Unit) {
        var failure:Throwable?=null
        i.runOnMainSync { try { block() } catch(e:Throwable) { failure=e } }
        failure?.let { throw it }
    }
    try {
        main {
            session=ctor.newInstance(context)
            player=ExoPlayer.Builder(context).build().apply { setMediaItem(MediaItem.fromUri(android.net.Uri.fromFile(file)));repeatMode=androidx.media3.common.Player.REPEAT_MODE_ONE;prepare();play() }
        }
        var ready=false
        for (n in 0 until 80) { main { ready=player!!.audioSessionId>0 }; if(ready)break;Thread.sleep(100) }
        check(ready) { "Audio session unavailable" }
        main {
            val state=session!!
            attach.invoke(state,player)
            check(state.bands.isNotEmpty()) { state.eqStatus }
            check(MusicEqualizer.presets.size==16)
            for(preset in MusicEqualizer.presets) {
                state.selectEqualizer(preset.id)
                check(state.eqEnabled && state.eqMode==preset.id) { "Preset not enabled: ${preset.id}" }
                val curve=MusicEqualizer.curve(preset.id,emptyList())
                state.bands.forEach { (frequency,actual) ->
                    // Android effect implementations may quantize gains to 1 dB.
                    val expected=MusicEqualizer.gainAt(frequency,curve,state.eqMinimum,state.eqMaximum)
                    check(kotlin.math.abs(actual-expected)<=100) { "Gain not applied: ${preset.id}/$frequency expected=$expected actual=$actual" }
                }
            }
            state.band(0,250);state.saveEqualizerCustom()
            check(state.eqMode==MusicEqualizer.CUSTOM)
            restored=ctor.newInstance(context)
            attach.invoke(restored,player)
            check(restored!!.eqRequested && restored!!.eqMode==MusicEqualizer.CUSTOM && restored!!.bands==state.bands) { "Custom bands did not restore" }
            restored!!.equalize(false)
            check(!restored!!.eqEnabled && !prefs.getBoolean("eq-enabled",true))
        }
        return "PASS: 16 presets applied and read back from Android Equalizer; manual gains and enabled state persist after session recreation. Audible sound requires Galaxy."
    } finally {
        main {
            for(s in listOfNotNull(session,restored)) {
                s.close()
                val f=MusicSession::class.java.getDeclaredField("scope").apply {isAccessible=true}
                (f.get(s) as CoroutineScope).cancel()
            }
            player?.release()
        }
        file.delete()
        prefs.edit().remove("eq-enabled").remove("eq-mode").remove("eq-custom").apply {
            old.forEach { (key,value)->when(value){is Boolean->putBoolean(key,value);is String->putString(key,value)} }
        }.commit()
    }
}
