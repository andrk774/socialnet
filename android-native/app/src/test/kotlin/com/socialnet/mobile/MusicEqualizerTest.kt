package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicEqualizerTest {
    @Test fun presetsAreUniqueBoundedAndCoverAllReferenceBands() {
        assertEquals(16, MusicEqualizer.presets.size)
        assertEquals(16, MusicEqualizer.presets.map { it.id }.distinct().size)
        MusicEqualizer.presets.forEach {
            assertEquals(5, it.gains.size)
            assertTrue(it.gains.all { gain -> gain in -400..400 })
            assertTrue(it.title.isNotBlank() && it.description.isNotBlank())
        }
    }

    @Test fun interpolatesInOctavesAndClampsToHardwareLimits() {
        val curve = listOf(100 to -400, 400 to 400)
        assertEquals(0, MusicEqualizer.gainAt(200, curve, -1500, 1500))
        assertEquals(-400, MusicEqualizer.gainAt(1, curve, -1500, 1500))
        assertEquals(400, MusicEqualizer.gainAt(20000, curve, -1500, 1500))
        assertEquals(200, MusicEqualizer.gainAt(400, curve, -200, 200))
        assertEquals(-200, MusicEqualizer.gainAt(100, curve, -200, 200))
    }

    @Test fun restoresCustomCurveAcrossDifferentDeviceBandLayouts() {
        val original = listOf(100 to -300, 400 to 300, 1600 to 0)
        val restored = MusicEqualizer.decodeCustom(MusicEqualizer.encodeCustom(original))
        assertEquals(original, restored)
        assertEquals(0, MusicEqualizer.gainAt(200, restored, -1500, 1500))
        assertEquals(150, MusicEqualizer.gainAt(800, restored, -1500, 1500))
        assertEquals(original, MusicEqualizer.curve("custom", restored))
    }

    @Test fun invalidPreferencesUseSafeDefaults() {
        listOf(null, "", "100:1;100:2", "0:100", "60:32768", "60:-32769", "60:x", "60:0:1", "a".repeat(1025),
            (1..33).joinToString(";") { "$it:0" }).forEach {
            assertTrue(MusicEqualizer.decodeCustom(it).isEmpty())
        }
        assertEquals("flat", MusicEqualizer.validMode("missing"))
        assertEquals("flat", MusicEqualizer.validMode(null))
        assertEquals("custom", MusicEqualizer.validMode("custom"))
        assertEquals(0, MusicEqualizer.gainAt(1000, emptyList(), -1500, 1500))
    }

    @Test fun namedPresetDoesNotOverwriteCustomCurve() {
        val custom = listOf(100 to 123, 1000 to -456)
        val bass = MusicEqualizer.curve("bass", custom)
        assertEquals(400, MusicEqualizer.gainAt(60, bass, -1500, 1500))
        assertEquals(custom, MusicEqualizer.curve("custom", custom))
        assertTrue(MusicEqualizer.curve("flat", custom).all { it.second == 0 })
    }
}
