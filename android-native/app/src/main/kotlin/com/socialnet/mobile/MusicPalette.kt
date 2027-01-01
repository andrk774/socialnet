package com.socialnet.mobile

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp

internal val DefaultMusicShade = Color(0xFF354B43)

/**
 * Sample at most 24 × 24 pixels of the decoded artwork. Vote by hue instead of
 * averaging unrelated colours into grey. A white border or transparent padding
 * should never overwhelm a smaller coloured subject.
 */
internal fun musicCoverShade(width: Int, height: Int, pixel: (Int, Int) -> Int): Color {
    if (width <= 0 || height <= 0) return DefaultMusicShade
    val columns = minOf(24, width)
    val rows = minOf(24, height)
    // Twelve hue sectors, each storing its vote and three weighted channel sums.
    val bins = IntArray(12 * 4)
    var opaque = false
    for (row in 0 until rows) {
        val y = ((row + .5) * height / rows).toInt()
        for (column in 0 until columns) {
            val x = ((column + .5) * width / columns).toInt()
            val argb = pixel(x, y)
            val alpha = argb ushr 24
            if (alpha < 96) continue
            opaque = true
            val r = argb ushr 16 and 255
            val g = argb ushr 8 and 255
            val b = argb and 255
            val peak = maxOf(r, g, b)
            val chroma = peak - minOf(r, g, b)
            if (peak < 32 || chroma < 20) continue
            val hue = when (peak) {
                r -> (g - b).toFloat() / chroma
                g -> 2f + (b - r).toFloat() / chroma
                else -> 4f + (r - g).toFloat() / chroma
            }
            val index = ((hue * 2 + 12.5f).toInt() % 12) * 4
            val vote = alpha * chroma / 255
            bins[index] += vote
            bins[index + 1] += r * vote
            bins[index + 2] += g * vote
            bins[index + 3] += b * vote
        }
    }
    val best = (bins.indices step 4).maxBy { bins[it] }
    if (bins[best] == 0) return if (opaque) Color(0xFF505467) else DefaultMusicShade
    val r = bins[best + 1]
    val g = bins[best + 2]
    val b = bins[best + 3]
    // Keep even very bright artwork readable under white header icons.
    val scale = .64f / maxOf(r, g, b)
    return Color(r * scale, g * scale, b * scale)
}

internal fun musicAccent(shade: Color, lightSurface: Boolean = false): Color {
    if (lightSurface) return lerp(shade, Color.Black, .28f)
    val scale = .98f / maxOf(shade.red, shade.green, shade.blue, .01f)
    return lerp(Color(shade.red * scale, shade.green * scale, shade.blue * scale), Color.White, .57f)
}
