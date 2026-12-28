package com.socialnet.mobile

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.Animatable
import android.graphics.drawable.AnimatedImageDrawable
import android.os.Build
import android.widget.ImageView
import androidx.annotation.RequiresApi
import coil3.size.ScaleDrawable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import pl.droidsonroids.gif.GifDrawable

internal fun verifyLiveGif(context: Context): String = runBlocking {
    check(Build.VERSION.SDK_INT >= 28) { "Both decoders require an API 28+ test device" }
    val bytes = context.assets.open("mango-gift.gif").use { it.readBytes() }
    var frameCount = 0
    // Ask the JNI decoder for the actual frame count once, then test both engines against it.
    for (native in listOf(true, false)) {
        val frame = decodeLiveGif(context, bytes, preferNative = native)
        withContext(Dispatchers.Main) {
            if (native) frameCount = (frame.drawable as? GifDrawable)?.numberOfFrames ?: 0
            exerciseLiveGif(context, frame, native, frameCount)
        }
    }
    "PASS LiveGif: Coil and JNI rendered loop, stop, one-shot, replay and release\n"
}

@RequiresApi(28)
private suspend fun exerciseLiveGif(context: Context, frame: LiveGifFrame, native: Boolean, frameCount: Int) {
    val name = if (native) "JNI" else "Coil"
    val drawable = frame.drawable
    val view = ImageView(context)
    var previous = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888)
    var current = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888)
    val canvas = Canvas()
    try {
        check(frame.native == native) { "$name decoder unexpectedly fell back" }
        val animation = drawable as Animatable
        val gif = drawable as? GifDrawable
        val platform = ((drawable as? ScaleDrawable)?.child ?: drawable) as? AnimatedImageDrawable
        if (native) {
            check(gif != null && !gif.isRecycled && frameCount > 1) { "JNI decode failed" }
        } else {
            check(platform != null) { "Expected Android animated image through Coil" }
        }
        view.setImageDrawable(drawable)
        view.layout(0, 0, current.width, current.height)
        // An unattached ImageView otherwise marks the JNI drawable invisible.
        drawable.setVisible(true, false)

        fun drawInto(bitmap: Bitmap) {
            bitmap.eraseColor(Color.TRANSPARENT)
            canvas.setBitmap(bitmap)
            view.draw(canvas)
        }

        suspend fun playAndVerify(loop: Boolean, minChanges: Int = 1) {
            frame.play(loop)
            if (native) {
                check(gif!!.loopCount == (if (loop) 0 else 1)) { "JNI loop count" }
            } else {
                check(platform!!.repeatCount == (if (loop) AnimatedImageDrawable.REPEAT_INFINITE else 0)) {
                    "Coil repeat count"
                }
            }
            // Drive software drawing even with system animations disabled. JNI reset is
            // asynchronous. Observe real pixels and completion, never a fixed frame deadline.
            withTimeout(45_000) {
                while (!animation.isRunning) delay(25)
                drawInto(previous)
                var changes = 0
                do {
                    delay(40)
                    drawInto(current)
                    if (!previous.sameAs(current)) changes++
                    val swap = previous
                    previous = current
                    current = swap
                    if (loop && changes >= minChanges) break
                } while (animation.isRunning)
                check(changes >= minChanges) { "$name rendered only $changes frame changes" }
                check(animation.isRunning == loop) { "$name unexpected playback state" }
            }
        }

        // A single pass cannot produce as many transitions as there are frames.
        playAndVerify(loop = true, minChanges = frameCount)
        frame.stop()
        check(!animation.isRunning) { "$name stop failed" }
        repeat(2) { playAndVerify(loop = false) }
        playAndVerify(loop = true)
    } finally {
        view.setImageDrawable(null)
        frame.release()
        canvas.setBitmap(null)
        previous.recycle()
        current.recycle()
    }
    check(drawable.callback == null && !(drawable as Animatable).isRunning) { "$name still active" }
    if (native) check((drawable as GifDrawable).isRecycled) { "JNI decoder was not recycled" }
}
