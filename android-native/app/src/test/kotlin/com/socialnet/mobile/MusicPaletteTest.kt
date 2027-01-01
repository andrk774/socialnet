package com.socialnet.mobile

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.*
import org.junit.Test

class MusicPaletteTest {
    @Test fun avoidsWhiteBordersTransparencyAndOppositeHueCancellation() {
        val shade = musicCoverShade(24, 24) { x, y ->
            when {
                x < 8 -> 0x0010FF10
                y < 10 -> 0xFFFFFFFF.toInt()
                x > 18 -> 0xFF08DDDD.toInt()
                else -> 0xFFFF151F.toInt()
            }
        }
        assertTrue(shade.red > 4 * maxOf(shade.green, shade.blue))
        assertEquals(1f, shade.alpha, 0f)
    }

    @Test fun noArtAndMonochromeUseStableFallbacks() {
        assertEquals(DefaultMusicShade, musicCoverShade(0, 1) { _, _ -> error("empty cover") })
        assertEquals(DefaultMusicShade, musicCoverShade(1, 1) { _, _ -> 0x00FF0000 })
        val black = musicCoverShade(1, 1) { _, _ -> 0xFF000000.toInt() }
        val white = musicCoverShade(16, 16) { _, _ -> -1 }
        assertEquals(black, white)
        assertNotEquals(DefaultMusicShade, black)
    }

    @Test fun samplingStaysInsideArtworkAndHasFixedUpperBound() {
        for ((width, height) in listOf(1 to 1, 1 to 6000, 47 to 47, 8192 to 8011)) {
            var samples = 0
            val shade = musicCoverShade(width, height) { x, y ->
                assertTrue(x in 0 until width && y in 0 until height)
                samples++
                0xFF00FF00.toInt()
            }
            assertEquals(minOf(24, width) * minOf(24, height), samples)
            assertTrue(shade.green > .6f && shade.red < .05f)
        }
    }

    @Test fun controlIconsKeepContrastOnLightAndDarkSurfaces() {
        for (rgb in listOf(0x00FFFF, 0x0000FF, 0xFF0000, 0xFFFF00, 0xFF00FF, 0x00FF00, 0x222222, 0x04061A)) {
            val shade = musicCoverShade(1, 1) { _, _ -> rgb or (255 shl 24) }
            val bright = musicAccent(shade)
            val dark = musicAccent(shade, lightSurface = true)
            assertTrue((bright.luminance() + .05f) / (Color(0xFF131218).luminance() + .05f) >= 4.5f)
            assertTrue(1.05f / (dark.luminance() + .05f) >= 4.5f)
        }
    }
}
