package com.socialnet.mobile

import kotlin.math.*

internal val playerStyleNames = linkedMapOf(
    "line" to "Обычная линия", "wave" to "Синусоидальная волна",
    "spectrum" to "Звуковой спектр", "glow" to "Светящийся ползунок",
    "gradient" to "Градиентная полоса", "pulse" to "Импульсная волна"
)
internal val playerStyles = playerStyleNames.keys
internal fun waveMarkerVisible(style:String, enabled:Boolean) =
    enabled && (style=="wave" || style=="pulse" || style=="spectrum")
internal fun playerStyle(stored:String?) = stored?.takeIf { it in playerStyles } ?: "wave"

// A missing capture session is distinct from actual silence on a playing track.
internal fun playbackSignal(enabled:Boolean,frame:MusicSpectrum):MusicSpectrum? =
    frame.takeIf { enabled && it.measured }

internal fun pausedSpectrum(enabled: Boolean, playing: Boolean, frame: MusicSpectrum): MusicSpectrum? =
    if (playing) null else playbackSignal(enabled, frame)

data class MusicSpectrum(
    val bands: List<Float> = List(24) { 0f },
    val bass: Float = 0f,
    val level: Float = 0f,
    val beat: Float = 0f,
    val bpm: Int? = null,
    val measured: Boolean = false,
)

/** Processes Android Visualizer's signed complex FFT. Values are relative, not calibrated dB SPL. */
class MusicSpectrumAnalyzer {
    private val history = ArrayDeque<Double>()
    private val intervals = ArrayDeque<Long>()
    private var previous = 0.0
    private var lastBeat = -1L
    private var lastFrame = -1L
    private var sampleRate = 0
    private var captureSize = 0
    private var pulse = 0f
    private var smoothed = FloatArray(24)

    fun reset() {
        history.clear(); intervals.clear(); previous = 0.0; lastBeat = -1; lastFrame = -1
        sampleRate = 0; captureSize = 0; pulse = 0f; smoothed.fill(0f)
    }

    fun analyze(fft: ByteArray, rateHz: Int, nowMs: Long): MusicSpectrum {
        if (fft.size < 32 || fft.size and (fft.size - 1) != 0 || rateHz < 8000 || nowMs < 0) {
            reset(); return MusicSpectrum()
        }
        if (sampleRate != rateHz || captureSize != fft.size || (lastFrame >= 0 && (nowMs <= lastFrame || nowMs - lastFrame > 1000))) reset()
        sampleRate = rateHz; captureSize = fft.size
        val dt = if (lastFrame < 0) 50L else nowMs - lastFrame
        lastFrame = nowMs
        val peaks = FloatArray(24)
        val maxHz = min(16000.0, rateHz / 2.0)
        var bassSum = 0.0; var bassCount = 0; var total = 0.0
        // fft[0] is DC; fft[1] is Nyquist. Remaining pairs are signed real/imaginary parts.
        for (bin in 1 until fft.size / 2) {
            val hz = bin.toDouble() * rateHz / fft.size
            val magnitude = hypot(fft[2 * bin].toDouble(), fft[2 * bin + 1].toDouble()) / 128.0
            total += magnitude * magnitude
            if (hz in 40.0..250.0) { bassSum += magnitude * magnitude; bassCount++ }
            if (hz in 40.0..maxHz) {
                val band = (ln(hz / 40.0) / ln(maxHz / 40.0) * 24).toInt().coerceIn(0,23)
                peaks[band] = max(peaks[band], magnitude.toFloat())
            }
        }
        val energy = sqrt(bassSum / bassCount.coerceAtLeast(1))
        val mean = if (history.isEmpty()) 0.0 else history.average()
        val deviation = if (history.isEmpty()) 0.0 else sqrt(history.sumOf { (it-mean).pow(2) } / history.size)
        // Low-frequency onset above a rolling baseline, with a refractory period.
        val onset = history.size >= 8 && energy > max(0.025, mean * 1.5 + deviation * 0.6) &&
            energy - previous > max(0.015, mean * 0.25) && (lastBeat < 0 || nowMs-lastBeat >= 280)
        if (onset) {
            if (lastBeat >= 0) {
                val interval = nowMs-lastBeat
                if (interval in 300..1000) { intervals.addLast(interval); if (intervals.size>8) intervals.removeFirst() }
                else intervals.clear()
            }
            lastBeat = nowMs; pulse = 1f
        } else pulse *= exp(-dt / 180.0).toFloat()
        if (lastBeat >= 0 && nowMs-lastBeat > 2000) { intervals.clear(); lastBeat = -1 }
        history.addLast(energy); if (history.size>30) history.removeFirst()
        previous = energy
        var bpm: Int? = null
        if (intervals.size>=4) {
            val sorted=intervals.sorted();val median=sorted[sorted.size/2].toDouble()
            if (intervals.count { abs(it-median)/median < .16 } >= ceil(intervals.size*.8).toInt()) bpm=(60000/median).roundToInt()
        }
        fun display(value:Double)=(ln1p(value*18)/ln(19.0)).toFloat().coerceIn(0f,1f)
        smoothed = FloatArray(24) { i ->
            val target=display(peaks[i].toDouble());val tau=if(target>smoothed[i]) 45.0 else 180.0
            smoothed[i]+(target-smoothed[i])*(1-exp(-dt/tau)).toFloat()
        }
        return MusicSpectrum(smoothed.toList(),display(energy),display(sqrt(total/(fft.size/2-1))),pulse,bpm,measured=true)
    }
}
