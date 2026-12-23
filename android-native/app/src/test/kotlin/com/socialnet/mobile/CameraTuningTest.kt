package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class CameraTuningTest {
    private val w=96
    private val h=80
    private fun gray(g:Int) = (255 shl 24) or (0x010101*g)
    private fun stripes()=IntArray(w*h){if(it%2==0)gray(20) else gray(200)}
    private fun person()=PersonMap(5,1,floatArrayOf(0f,0f,1f,1f,1f))

    @Test fun swipesSwitchOneModeWithoutWrapping(){
        assertEquals(ShootMode.VIDEO,ShootMode.PHOTO.swipe(-120f,8f,44f))
        assertEquals(ShootMode.PHOTO,ShootMode.VIDEO.swipe(65f,-7f,44f))
        assertEquals(ShootMode.VIDEO,ShootMode.VIDEO.swipe(-80f,0f,44f))
        assertEquals(ShootMode.APERTURE,ShootMode.APERTURE.swipe(120f,0f,44f))
        assertEquals(ShootMode.NIGHT,ShootMode.PORTRAIT.swipe(120f,0f,44f))
    }
    @Test fun verticalAndShortMovementsDoNotChangeMode(){
        for(m in ShootMode.entries){
            assertEquals(m,m.swipe(40f,8f,44f))
            assertEquals(m,m.swipe(-56f,99f,44f))
        }
    }
    @Test fun zoomObeysBothLensLimits(){
        assertEquals(.6f,cameraZoom(1f,.1f,.6f,8f),.001f)
        assertEquals(8f,cameraZoom(3f,4f,1f,8f),.001f)
        assertEquals(1f,cameraZoom(2f,.5f,1f,1f),.001f)
    }
    @Test fun videoTimerIsReadable(){
        assertEquals("00:00",recordTime(0))
        assertEquals("00:08",recordTime(8))
        assertEquals("01:00",recordTime(60))
    }
    @Test fun normalPhotoAndVideoPreserveColors(){
        for(m in listOf(ShootMode.PHOTO,ShootMode.VIDEO)){
            val frame=stripes()
            PhotoProcessor.apply(frame,w,h,PhotoTuning(m),emptyList(),person())
            assertArrayEquals(stripes(),frame)
        }
    }
    @Test fun nightLiftsShadowsAndKeepsWhite(){
        for(v in listOf(0,24,255)){
            val frame=IntArray(w*h){gray(v)}
            PhotoProcessor.apply(frame,w,h,PhotoTuning(ShootMode.NIGHT),emptyList(),null)
            if(v==24)assertTrue(frame.all{(it and 255)>24}) else assertTrue(frame.all{it==gray(v)})
        }
    }
    @Test fun maskUsesBothAxesAndHandlesBorders(){
        val map=PersonMap(2,2,floatArrayOf(0f,0f,0f,1f))
        assertEquals(.25f,map.confidence(.5f,.5f),.001f)
        assertEquals(1f,map.confidence(1f,1f),.001f)
        assertEquals(0f,map.confidence(-.1f,.5f),.001f)
    }
    @Test fun portraitBlursOnlyBackground(){
        val original=stripes()
        val frame=original.clone()
        PhotoProcessor.apply(frame,w,h,PhotoTuning(ShootMode.PORTRAIT),emptyList(),person())
        assertNotEquals(original[4],frame[4])
        assertEquals(original[65],frame[65])
        assertTrue(frame.all{it ushr 24==255})
    }
    @Test fun portraitWithoutPersonNeverBlursEntireImage(){
        val frame=stripes()
        PhotoProcessor.apply(frame,w,h,PhotoTuning(ShootMode.PORTRAIT),emptyList(),PersonMap(1,1,floatArrayOf(.1f)))
        assertArrayEquals(stripes(),frame)
    }
    @Test fun apertureFollowsTapOnObjectsAndSupportsDisablingBlur(){
        val frame=stripes()
        val config=PhotoTuning(ShootMode.APERTURE,focus=CameraPoint(.1f,.2f))
        PhotoProcessor.apply(frame,w,h,config.copy(blur=0f),emptyList(),null)
        assertArrayEquals(stripes(),frame)
        PhotoProcessor.apply(frame,w,h,config,emptyList(),null)
        assertEquals(stripes()[w*16+10],frame[w*16+10])
        assertNotEquals(stripes()[w*70+80],frame[w*70+80])
    }
    @Test fun retouchSmoothsFaceButLeavesEyesAndSurroundings(){
        val image=IntArray(w*h){gray(128)}
        val center=w*42+48
        image[center]=gray(139)
        image[center+5]=gray(20)
        image[0]=gray(139)
        val faces=listOf(StoryFace(.5f,.45f,.5f,0f))
        PhotoProcessor.apply(image,w,h,PhotoTuning(ShootMode.PORTRAIT,blur=0f,retouch=.8f),faces,null)
        assertTrue((image[center] and 255) in 128..138)
        assertEquals(gray(20),image[center+5])
        assertEquals(gray(139),image[0])
    }
    @Test fun portraitHandlesVeryNarrowImagesAndFacesOutsideFrame(){
        for(m in ShootMode.entries){
            val image=intArrayOf(gray(128))
            PhotoProcessor.apply(image,1,1,PhotoTuning(m),listOf(StoryFace(-.15f,1.1f,.35f,0f)),null)
            assertEquals(255,image[0] ushr 24)
        }
    }
}
