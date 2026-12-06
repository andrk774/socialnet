package com.socialnet.mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.audiofx.Visualizer
import android.os.SystemClock
import kotlinx.coroutines.*

/** Captures only our positive playback audio session ID, never the global output mix or microphone. */
class MusicAudioAnalysis(private val context:Context, private val scope:CoroutineScope,
    private val publish:(MusicSpectrum,String)->Unit) {
    private val lock=Any()
    private var effect:Visualizer?=null
    private var job:Job?=null
    private var generation=0
    private var session=0

    fun stop(status:String="") {
        generation++; job?.cancel();job=null;session=0
        synchronized(lock){runCatching{effect?.enabled=false};runCatching{effect?.release()};effect=null}
        publish(MusicSpectrum(),status)
    }

    fun start(sessionId:Int) {
        if (sessionId<=0) { stop("Источник звука ещё не готов");return }
        if(session==sessionId&&job?.isActive==true)return
        stop()
        if(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){stop("Разрешите анализ аудио в настройках плеера");return}
        try {
            val visualizer=Visualizer(sessionId)
            synchronized(lock){effect=visualizer}
            val range=Visualizer.getCaptureSizeRange()
            val size=range[1].coerceAtMost(2048).coerceAtLeast(range[0])
            check(visualizer.setCaptureSize(size)==Visualizer.SUCCESS)
            check(visualizer.setScalingMode(Visualizer.SCALING_MODE_AS_PLAYED)==Visualizer.SUCCESS)
            check(visualizer.setEnabled(true)==Visualizer.SUCCESS)
            session=sessionId;val currentGeneration=generation
            publish(MusicSpectrum(),"Анализируется звук трека")
            job=scope.launch(Dispatchers.Default){
                val analyzer=MusicSpectrumAnalyzer();val bytes=ByteArray(size)
                try {
                    while(isActive){
                        val rate=synchronized(lock){
                            if(effect!==visualizer)return@launch
                            check(visualizer.getFft(bytes)==Visualizer.SUCCESS)
                            visualizer.samplingRate/1000 // Android reports milli-Hz.
                        }
                        val frame=analyzer.analyze(bytes,rate,SystemClock.elapsedRealtime())
                        withContext(Dispatchers.Main.immediate){if(generation==currentGeneration)publish(frame,"Анализируется звук трека")}
                        delay(50)
                    }
                }catch(e:CancellationException){throw e}catch(_:Exception){
                    withContext(Dispatchers.Main.immediate){if(generation==currentGeneration)stop("Анализ звука недоступен на этом устройстве")}
                }
            }
        }catch(_:Exception){stop("Анализ звука недоступен на этом устройстве")}
    }
}
