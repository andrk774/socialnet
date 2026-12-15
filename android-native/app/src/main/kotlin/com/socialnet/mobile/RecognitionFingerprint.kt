package com.socialnet.mobile

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** Keep the wire format and spectral bands in sync with internal/av/recognition.go. */
internal object RecognitionFingerprint {
    const val SAMPLE_RATE = 8000
    const val SAMPLES = SAMPLE_RATE * 8
    private const val SIZE = 1024
    private const val STEP = 256
    private val bands = intArrayOf(
        20,22,24,26,29,31,34,38,41,45,50,54,59,65,71,78,85,94,102,112,123,135,147,161,177,193,212,232,254,278,305,334,365,400
    )
    private val window = DoubleArray(SIZE) { .5 - .5 * cos(2 * PI * it / (SIZE - 1)) }
    private val cosines = DoubleArray(SIZE / 2) { cos(-2 * PI * it / SIZE) }
    private val sines = DoubleArray(SIZE / 2) { sin(-2 * PI * it / SIZE) }

    // Every 32 ms a bit per adjacent pair of frequency bands records whether
    // their energy ratio increased. Relative changes tolerate different volume levels.
    fun encode(samples: ShortArray): ByteArray? {
        require(samples.size == SAMPLES)
        val frames = (samples.size - SIZE) / STEP + 1
        val output = ByteBuffer.allocate((frames - 2) * 4).order(ByteOrder.LITTLE_ENDIAN)
        val real = DoubleArray(SIZE)
        val imaginary = DoubleArray(SIZE)
        val history = Array(2) { DoubleArray(33) }
        val energy = DoubleArray(33)
        val distinct = mutableSetOf<Int>()
        for (frame in 0 until frames) {
            for (i in window.indices) real[Integer.reverse(i) ushr 22] = samples[frame * STEP + i] * window[i]
            imaginary.fill(0.0)
            var half = 1
            while (half < SIZE) {
                for (start in 0 until SIZE step 2 * half) {
                    for (j in 0 until half) {
                        val a = start + j
                        val b = a + half
                        val k = j * (SIZE / 2 / half)
                        val re = real[b] * cosines[k] - imaginary[b] * sines[k]
                        val im = real[b] * sines[k] + imaginary[b] * cosines[k]
                        real[b] = real[a] - re
                        imaginary[b] = imaginary[a] - im
                        real[a] += re
                        imaginary[a] += im
                    }
                }
                half *= 2
            }
            energy.fill(0.0)
            for (band in energy.indices) {
                for (i in bands[band] until bands[band + 1]) {
                    energy[band] += real[i] * real[i] + imaginary[i] * imaginary[i]
                }
            }
            val previous = history[frame % 2]
            if (frame >= 2) {
                var word = 0
                for (j in 0 until 32) {
                    if (energy[j] * previous[j + 1] > energy[j + 1] * previous[j]) word = word or (1 shl j)
                }
                if (word.countOneBits() in 6..26) distinct.add(word)
                output.putInt(word)
            }
            energy.copyInto(previous)
        }
        return output.array().takeIf { distinct.size >= (frames - 2) * 3 / 4 }
    }
}
