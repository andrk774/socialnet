package com.socialnet.mobile

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

internal data class PostPhoto(val bytes: ByteArray, val preview: Bitmap)

internal suspend fun preparePostPhoto(context: Context, uri: Uri): PostPhoto = withContext(Dispatchers.IO) {
    val job = currentCoroutineContext()
    val source = context.contentResolver.openAssetFileDescriptor(uri, "r")
        ?: error("Не удалось открыть фото.")
    source.use { asset ->
        val size = asset.parcelFileDescriptor.statSize
        // Prefer a seekable local file. No second copy of a large gallery image is needed.
        if (asset.startOffset == 0L && size > 0L && asset.length == size) {
            checkSourceSize(size)
            return@withContext asset.createInputStream().use { decodePostPhoto(it) }
        }
        if (asset.length >= 0) checkSourceSize(asset.length)
        // A non-seekable stream needs a private, short-lived backing file for the decoder.
        val tmp = File.createTempFile("post-", ".tmp", context.cacheDir)
        try {
            tmp.inputStream().use { local ->
                tmp.outputStream().use { sink ->
                    tmp.delete() // The open descriptors stay valid until close, including on cancellation.
                    var nextCheck = 0L
                    asset.createInputStream().use { input ->
                        copyPhotoStream(input, sink) { written ->
                            job.ensureActive()
                            if (written >= nextCheck) {
                                check(context.cacheDir.usableSpace > 32L * 1024 * 1024) {
                                    "Недостаточно места для подготовки фото."
                                }
                                nextCheck = written + 1024 * 1024
                            }
                        }
                    }
                }
                job.ensureActive()
                decodePostPhoto(local)
            }
        } finally {
            tmp.delete()
        }
    }
}

internal fun decodePostPhoto(source: FileInputStream): PostPhoto {
    val fd = source.fd
    val info = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFileDescriptor(fd, null, info)
    check(info.outMimeType?.startsWith("image/") == true) { "Отсутствует поддержка этого формата фото." }
    val sample = postSampleSize(info.outWidth, info.outHeight)
    val orientation = try {
        source.channel.position(0)
        ExifInterface(source.buffered()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    } catch (_: java.io.IOException) {
        ExifInterface.ORIENTATION_NORMAL
    }
    source.channel.position(0)
    val input = BitmapFactory.decodeFileDescriptor(fd, null, BitmapFactory.Options().apply { inSampleSize = sample })
        ?: error("Не удалось прочитать изображение.")
    val result = try {
        val transform = Matrix()
        when (orientation) {
            2 -> transform.setScale(-1f, 1f)
            3 -> transform.setRotate(180f)
            4 -> transform.setScale(1f, -1f)
            5 -> { transform.setRotate(90f); transform.postScale(-1f, 1f) }
            6 -> transform.setRotate(90f)
            7 -> { transform.setRotate(-90f); transform.postScale(-1f, 1f) }
            8 -> transform.setRotate(-90f)
        }
        val bounds = RectF(0f, 0f, input.width.toFloat(), input.height.toFloat())
        transform.mapRect(bounds)
        transform.postTranslate(-bounds.left, -bounds.top)
        val scale = minOf(1f, 2560f / maxOf(bounds.width(), bounds.height()))
        transform.postScale(scale, scale)
        val target = Bitmap.createBitmap(
            (bounds.width() * scale).roundToInt().coerceAtLeast(1),
            (bounds.height() * scale).roundToInt().coerceAtLeast(1),
            Bitmap.Config.ARGB_8888,
        )
        Canvas(target).apply {
            drawColor(Color.WHITE)
            drawBitmap(input, transform, Paint(Paint.FILTER_BITMAP_FLAG))
        }
        target
    } finally {
        input.recycle()
    }
    try {
        val encoded = ByteArrayOutputStream()
        for (quality in listOf(92, 82, 70)) {
            encoded.reset()
            check(result.compress(Bitmap.CompressFormat.JPEG, quality, encoded)) { "Не удалось подготовить фото." }
            if (encoded.size() <= POST_UPLOAD_LIMIT) break
        }
        check(encoded.size() in 1..POST_UPLOAD_LIMIT) { "Не удалось уменьшить фото до 10 МБ." }
        val scale = minOf(1f, 480f / maxOf(result.width, result.height))
        val preview = Bitmap.createScaledBitmap(
            result, (result.width * scale).roundToInt().coerceAtLeast(1),
            (result.height * scale).roundToInt().coerceAtLeast(1), true,
        )
        return PostPhoto(encoded.toByteArray(), if (preview === result) result.copy(Bitmap.Config.ARGB_8888, false) else preview)
    } finally {
        result.recycle()
    }
}
