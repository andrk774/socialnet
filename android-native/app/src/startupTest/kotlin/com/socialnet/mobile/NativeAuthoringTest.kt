package com.socialnet.mobile

import androidx.media3.effect.*
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class NativeAuthoringTest {
    @Test fun editUsesCropBeforeCaptionAndOmitsUnusedEffects() {
        assertTrue(VideoEdit().effects().videoEffects.isEmpty())
        val settings = VideoEdit(frame=ClipFrame.Portrait,filter=ClipFilter.Mono,mirror=true)
            .rotate().withCaption("В пути")
        val effects = settings.effects().videoEffects
        assertEquals(4,effects.size)
        assertTrue(effects.first() is ScaleAndRotateTransformation)
        assertTrue(effects[1] is Presentation)
        assertTrue(effects[2] is RgbFilter)
        assertTrue(effects.last() is OverlayEffect)
        ClipFilter.entries.filterNot { it == ClipFilter.None }.forEach {
            assertEquals(1,VideoEdit(filter=it).effects().videoEffects.size)
        }
    }

    @Test fun tripPayloadsUseLocalDaysButPreciseDepartureInstants() {
        val time = LocalDateTime.of(2027,3,1,9,30)
        val ride = TripInput("rides"," Парк "," Озеро ","Термос",time,3)
        val instant = time.atZone(ZoneId.systemDefault()).toInstant()
        assertEquals(instant,Instant.parse(ride.body().getString("departs_at")))
        assertEquals("Парк",ride.body().getString("from"))
        assertEquals("Озеро",ride.body().getString("to"))
        val hike = ride.copy(section="hikes").body()
        assertEquals(instant,Instant.parse(hike.getString("starts_at")))
        assertEquals("hike",hike.getString("kind"))
        assertEquals(3,hike.getInt("capacity"))
        val board = ride.copy(section="companions").body()
        assertEquals("2027-03-01",board.getString("date_from"))
        assertEquals(3,board.getInt("seats"))
        assertFalse(board.has("departs_at"))
    }
}
