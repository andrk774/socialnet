package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MediaStabilityTest {
    private val one=StoryFace(.3f,.3f,.28f,0f,trackId=11)
    private val two=one.copy(x=.32f,trackId=22)
    @Test fun tracksAreIndependentAndLostFacesDisappear() {
        val jitter=one.copy(x=.31f,tilt=3f)
        val out=steadyMasks(listOf(one,two),listOf(two,jitter))
        assertEquals(two,out.first())
        assertTrue(out.last().x > one.x && out.last().x < jitter.x)
        assertTrue(out.last().tilt in 0.1f..2.9f)
        assertTrue(steadyMasks(out,emptyList()).isEmpty())
    }
    @Test fun noInterpolationAfterLargeJumpOrWithoutIdentity() {
        for (face in listOf(one.copy(x=.6f),one.copy(tilt=55f),one.copy(trackId=null,x=.32f),two))
            assertEquals(face,steadyMasks(listOf(one),listOf(face)).single())
    }
    @Test fun seeksStayInsideTrack() {
        assertEquals(0,seekPosition(-4,11000))
        assertEquals(0,seekPosition(500,1))
        assertEquals(10999,seekPosition(11000,11000))
        assertEquals(8732,seekPosition(8732,0))
        assertEquals(Int.MAX_VALUE,seekPosition(Long.MAX_VALUE,0))
    }
}
