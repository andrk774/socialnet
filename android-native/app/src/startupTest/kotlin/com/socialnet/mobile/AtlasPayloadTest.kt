package com.socialnet.mobile

import android.util.Base64
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class AtlasPayloadTest {
    @Test fun gpxImportsMatchRecorderAndRejectMalformedDataLocally() {
        val recorded=buildTrailFile(listOf(TrailPoint(55.1,60.0,1000),TrailPoint(55.2,60.1,2000)))
        validateTrail(recorded)
        val route="""<gpx><rte><rtept lat="56" lon="61"/><rtept lat="56.1" lon="61.1"/></rte></gpx>"""
        validateTrail(route.toByteArray())
        for(bad in listOf("<gpx/>","<html/>",route.replace("56.1","NaN"),
            route.replace("61.1","181"), "<!DOCTYPE gpx>"+route, route.dropLast(3))) {
            assertTrue(runCatching{validateTrail(bad.toByteArray())}.isFailure)
        }
    }

    @Test fun mappingUsesSegmentsAndSkipsMalformedPairs() {
        val route=JSONObject("""{"detail":[[[56.3,61.4],[60,190],[58,61]],[[59,62],[60,63]]],"preview":[[1,2]]}""")
        val lines=route.atlasLines()
        assertEquals(2,lines.size)
        assertEquals(listOf(AtlasPoint(56.3,61.4),AtlasPoint(58.0,61.0)),lines[0])
        route.remove("detail")
        assertEquals(listOf(listOf(AtlasPoint(1.0,2.0))),route.atlasLines())
    }

    @Test fun localSnapshotCarriesVisibleTilesAndAttributionWithoutRemoteIdentifiers() {
        val tile=AtlasTile(3,2,4)
        val bytes="map".toByteArray()
        val view=AtlasViewport(AtlasPoint(53.2,50.1),3)
        val snapshot=AtlasLayer(view,mapOf(tile to bytes),"OSM").snapshot()
        assertEquals(view.center,snapshot.atlasPoint())
        assertEquals(view.zoom,snapshot.getInt("zoom"))
        assertEquals("OSM",snapshot.getString("credit"))
        assertArrayEquals(bytes,Base64.decode(snapshot.getJSONObject("tiles").getString(tile.path),Base64.NO_WRAP))
        assertFalse(snapshot.toString().contains("https://"))
    }
}
