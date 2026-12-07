package com.socialnet.mobile

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.SystemClock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.sqrt

/** Decode actual PCM peaks into 48 time buckets with bounded work and no persistent audio copy. */
internal suspend fun decodeNoteWave(context: Context, uri: Uri): List<Float> = withContext(Dispatchers.IO) {
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
        extractor.setDataSource(context, uri, null)
        val track = (0 until extractor.trackCount).firstOrNull {
            extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
        } ?: return@withContext emptyList()
        val format = extractor.getTrackFormat(track)
        val duration = format.getLong(MediaFormat.KEY_DURATION)
        if (duration <= 0 || duration > 300_000_000) return@withContext emptyList()
        extractor.selectTrack(track)
        val decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
        codec = decoder; decoder.configure(format, null, null, 0); decoder.start()
        val peaks = FloatArray(48)
        val info = MediaCodec.BufferInfo()
        var inputEnded = false
        var outputEnded = false
        var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        var encoding = AudioFormat.ENCODING_PCM_16BIT
        val deadline = SystemClock.elapsedRealtime() + 15_000
        while (!outputEnded && SystemClock.elapsedRealtime() < deadline) {
            currentCoroutineContext().ensureActive()
            if (!inputEnded) {
                val input = decoder.dequeueInputBuffer(10_000)
                if (input >= 0) {
                    val buffer = decoder.getInputBuffer(input)!!
                    val size = extractor.readSampleData(buffer, 0)
                    if (size < 0) {
                        decoder.queueInputBuffer(input, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputEnded = true
                    } else {
                        decoder.queueInputBuffer(input, 0, size, extractor.sampleTime, 0); extractor.advance()
                    }
                }
            }
            val output = decoder.dequeueOutputBuffer(info, 10_000)
            if (output == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                val decoded = decoder.outputFormat
                rate = decoded.getInteger(MediaFormat.KEY_SAMPLE_RATE); channels = decoded.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                if (decoded.containsKey(MediaFormat.KEY_PCM_ENCODING)) encoding = decoded.getInteger(MediaFormat.KEY_PCM_ENCODING)
            } else if (output >= 0) {
                val pcm = decoder.getOutputBuffer(output)!!.order(ByteOrder.LITTLE_ENDIAN)
                pcm.position(info.offset); pcm.limit(info.offset + info.size)
                val bytes = if (encoding == AudioFormat.ENCODING_PCM_FLOAT) 4 else 2
                var sample = 0L
                while (pcm.remaining() >= bytes) {
                    val level = if (bytes == 4) abs(pcm.float) else abs(pcm.short.toInt()) / 32768f
                    val at = info.presentationTimeUs + sample / channels.coerceAtLeast(1) * 1_000_000 / rate.coerceAtLeast(1)
                    val bucket = (at * peaks.size / duration).toInt().coerceIn(0, peaks.lastIndex)
                    if (level.isFinite()) peaks[bucket] = maxOf(peaks[bucket], level.coerceAtMost(1f))
                    sample++
                }
                outputEnded = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                decoder.releaseOutputBuffer(output, false)
            }
        }
        if (!outputEnded) return@withContext emptyList()
        val max = peaks.maxOrNull()?.coerceAtLeast(.01f) ?: 1f
        peaks.map { sqrt(it / max) }
    } finally { runCatching { codec?.stop() }; codec?.release(); extractor.release() }
}
