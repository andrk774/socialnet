package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class FaceMasksTest {
    @Test fun eyesAndNoseScaleInPortraitWithEitherLandmarkOrder() {
        val l=CameraPoint(92f,160f)
        val r=CameraPoint(132f,190f)
        fun face(a:CameraPoint,b:CameraPoint)=maskAnchor(320,640,125f,CameraPoint(),0f,a,b,CameraPoint(97f,195f))
        val f=face(l,r)
        assertEquals(f,face(r,l))
        assertEquals(.35f,f.x,.0001f)
        assertEquals(175f/640,f.y,.0001f)
        assertEquals(36.87f,f.tilt,.01f)
        assertEquals(.4f,f.eyeGap,.0001f)
        assertEquals(0f,f.noseX,.0001f)
        assertEquals(.2f,f.noseY,.0001f)
    }
    @Test fun missingLandmarksKeepManualDefaults() {
        val f=maskAnchor(200,400,100f,CameraPoint(100f,160f),-15f,null,null,null)
        assertEquals(StoryFace(.5f,.4f,.5f,-15f),f)
    }

    @Test fun allEffectsHaveUniqueNamesAndKeepOldSelectionKeys() {
        val keys = listOf("none","panther","hero","fox","glasses","butterfly","panda","carnival",
            "cat","puppy","neon","crown","stars","hearts","blush","round","bunny","tiger","halo",
            "robot","party","flower","pirate","reef","orbit","crystal")
        assertEquals(keys, effectNames.take(keys.size).map { it.first })
        val catalog = effectNames.drop(1).map { it.first }
        assertEquals(64, catalog.distinct().size)
        assertEquals(catalog.toSet(), maskGroups.values.flatten().toSet())
        assertEquals(8, maskGroups.size)
        assertTrue(maskGroups.values.all { it.size == 8 })
        assertEquals(65, effectNames.distinctBy { it.second }.size)
    }
}
