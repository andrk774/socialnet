package com.socialnet.mobile

import java.io.ByteArrayInputStream
import java.net.URLDecoder
import java.time.ZoneId
import org.junit.Assert.*
import org.junit.Test

class AtlasPolicyTest {
    @Test fun coordinatesAreFiniteInRangeAndAcceptRussianDecimals() {
        assertEquals(AtlasPoint(55.761,37.591),AtlasPoint.parse("55,761","37.591"))
        listOf("Infinity","-91","90.0001","NaN","").forEach{assertNull(AtlasPoint.parse(it,"0"))}
        assertNull(AtlasPoint.parse("0","181"))
        assertNull(AtlasPoint.parse(null,"0"))
    }

    @Test fun projectionWrapsTheAntimeridianAndRestrictsRequestsToVisibleTiles() {
        val p=AtlasPoint(55.8,37.5)
        val world=AtlasPoint.fromWorld(p.x,p.y)
        assertEquals(p.lat,world.lat,1e-8)
        assertEquals(p.lon,world.lon,1e-8)
        val fit=fitAtlas(listOf(AtlasPoint(40.0,-179.9),AtlasPoint(40.0,179.9)))
        assertTrue(fit.zoom>=9)
        assertEquals(180.0,kotlin.math.abs(fit.center.lon),1e-5)
        val visible=fit.visible(2.0,2.0)
        assertTrue(visible.any{it.x==0} && visible.any{it.x==fit.width-1})
        val pole=AtlasViewport(AtlasPoint(90.0,180.0),13)
        val tiles=pole.visible(100000.0,100000.0)
        assertTrue(tiles.isNotEmpty() && tiles.size<=99)
        assertTrue(tiles.all{it.x in 0 until pole.width && it.y in 0 until pole.width})
        assertEquals("/tiles/2/1/3.png",AtlasTile(2,1,3).path)
        assertTrue(runCatching{AtlasTile(1,2,1)}.isFailure)
    }

    @Test fun searchUsesExclusiveNextDayInLocalTimeAndEncodesInput() {
        val query=AtlasQuery(AtlasPoint(51.0,7.0),500,"posts","distance","A & B","2026-03-29","2026-03-29")
        val path=query.path(30,ZoneId.of("Europe/Berlin"))
        assertTrue(path.contains("q=A+%26+B"))
        assertTrue(path.contains("offset=30"))
        val decoded=URLDecoder.decode(path,"UTF-8")
        assertTrue(decoded.contains("from=2026-03-28T23:00:00Z"))
        assertTrue(decoded.contains("until=2026-03-29T22:00:00Z"))
        assertTrue(runCatching{query.copy(from="2026-03-30").path()}.isFailure)
        assertTrue(runCatching{query.copy(radius=99).path()}.isFailure)
        assertTrue(runCatching{query.copy(kind="invalid").path()}.isFailure)
        assertTrue(runCatching{query.path(10000)}.isFailure)
    }

    @Test fun mapPinSelectionWorksAcrossLongitudeBoundary() {
        val view=AtlasViewport(AtlasPoint(0.0,179.9),5)
        val pins=listOf(AtlasPoint(0.0,160.0),AtlasPoint(0.0,-179.9))
        assertEquals(1,view.nearestPin(view.center,pins,.1))
        assertNull(view.nearestPin(view.center,pins,.001))
    }

    @Test fun externalProvidersOnlyAcceptTheirExactServerTemplates() {
        val provider=AtlasProvider.TWO_GIS
        val template=provider.prefix+"public-example"
        assertTrue(provider.accepts(template))
        assertFalse(provider.accepts(template.replace("tile0.maps.2gis.com","other.example")))
        assertFalse(provider.accepts(template+"&another=value"))
        assertFalse(AtlasProvider.YANDEX.accepts(template))
        assertFalse(AtlasProvider.OSM.accepts(template))
        assertTrue(provider.externalURL(template,AtlasTile(4,1,9)).contains("/4/1/9.png"))
    }

    @Test fun gpxInputMustBeNonempty() {
        assertTrue(runCatching{ByteArrayInputStream(byteArrayOf()).readTrailFile()}.isFailure)
        val content="<gpx />".toByteArray()
        assertArrayEquals(content,ByteArrayInputStream(content).readTrailFile())
    }
}
