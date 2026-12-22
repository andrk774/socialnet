package com.socialnet.mobile

import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class PlayerReleaseTest {
    private val track = "01234567-89ab-cdef-0123-456789abcdef"

    @Test fun feedKeepsLandscapeAndPanoramasAndBoundsPortraitHeight() {
        assertEquals(3.2f,feedPhotoRatio(3200,1000),.001f)
        assertEquals(1f,feedPhotoRatio(800,800),.001f)
        assertEquals(.6f,feedPhotoRatio(320,1800),.001f)
        assertTrue(feedPhotoRatio(0,0).isFinite())
    }

    @Test fun invalidAndOldLinksFallBackToCurrentTrackWithoutAnExternalRequest() = runBlocking {
        val seen=mutableListOf<String>()
        val result=playerArt(playerArtCandidates(track,ArtworkVariant.LARGE,listOf("expired","bad-data"))) {
            seen += it
            when(it) {
                "expired" -> throw ApiFailure(404,"old")
                "bad-data" -> null
                else -> "valid"
            }
        }
        assertEquals("valid",result)
        assertEquals(listOf("expired","bad-data","/audio-covers/$track.jpg?size=large"),seen)
        assertTrue(playerArtCandidates("../no",ArtworkVariant.LARGE, emptyList()).isEmpty())
        assertEquals("/audio-covers/$track.jpg?size=thumb",playerArtCandidates(track,ArtworkVariant.THUMB,emptyList()).first())
        assertEquals("/audio-covers/$track.jpg?size=original",playerArtCandidates(track,ArtworkVariant.ORIGINAL,emptyList()).first())
    }

    @Test(expected=java.io.IOException::class) fun disconnectedIsNotAnEmptyCover() {
        runBlocking { playerArt<String>(listOf("full")) { throw java.io.IOException() } }
    }
    @Test(expected=kotlinx.coroutines.CancellationException::class) fun changingTrackCancelsPendingArt() {
        runBlocking { playerArt(listOf("a","b")) { if(it=="a")throw kotlinx.coroutines.CancellationException() else it } }
    }
    @Test fun independentMarkerSettingForEveryStyle() {
        assertEquals(6, playerStyles.size)
        for(style in playerStyles) {
            assertFalse(waveMarkerVisible(style,false))
            assertEquals(style in listOf("wave","pulse","spectrum"),waveMarkerVisible(style,true))
        }
    }
    @Test fun dragPreservesFastMovementsAndStopsAtBothEnds() {
        assertEquals(3,dragDestination(3,30f,64f,10))
        assertEquals(6,dragDestination(3,180f,64f,10))
        assertEquals(0,dragDestination(1,-120f,64f,10))
        assertEquals(10,dragDestination(9,200f,64f,10))
    }
}
