package com.socialnet.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FaceMaskRenderTest {
    @Test fun eachMaterialIsDistinctAndPreviewAndExportPreserveIt() {
        val bitmap=Bitmap.createBitmap(320,400,Bitmap.Config.ARGB_8888)
        val canvas=Canvas(bitmap);val pixels=IntArray(320*400)
        val faces=listOf(StoryFace(.5f,.5f,.65f,0f))
        for((id,_) in effectNames.drop(1)) {
            val seen=mutableSetOf<Int>()
            for(look in MaskLook.entries) {
                bitmap.eraseColor(0)
                val effect=StoryEffect(mask=id,look=look)
                drawStoryEffects(canvas,320f,400f,effect,faces)
                bitmap.getPixels(pixels,0,320,0,0,320,400)
                assertTrue("$id/$look empty",pixels.any{it!=0})
                assertTrue("$id/$look duplicate",seen.add(pixels.contentHashCode()))
                assertEquals(look,effect.copy(auto=false).look)
            }
        }
        bitmap.recycle()
    }
    @Test fun allMasksDrawAtEachFaceAndManualPlacementWorksWithoutFaces() {
        val bitmap=Bitmap.createBitmap(400,300,Bitmap.Config.ARGB_8888)
        val canvas=Canvas(bitmap)
        val pixels=IntArray(400*300)
        val faces=listOf(StoryFace(.25f,.48f,.31f,12f),StoryFace(.75f,.43f,.28f,-10f))
        fun render(effect:StoryEffect, anchors:List<StoryFace>) {
            bitmap.eraseColor(0)
            drawStoryEffects(canvas,400f,300f,effect,anchors)
            bitmap.getPixels(pixels,0,400,0,0,400,300)
        }
        val seen=mutableSetOf<Int>()
        render(StoryEffect(),faces)
        assertTrue(pixels.all { it==0 })
        for((id,_) in effectNames.drop(1)){
            render(StoryEffect(id),faces)
            assertTrue(id,pixels.indices.any { it%400<200 && pixels[it]!=0 })
            assertTrue(id,pixels.indices.any { it%400>=200 && pixels[it]!=0 })
            assertTrue(id,seen.add(pixels.contentHashCode()))
        }
        render(StoryEffect("fox"),emptyList())
        assertTrue(pixels.all { it==0 })
        render(StoryEffect("fox",auto=false),emptyList())
        assertTrue(pixels.any { it!=0 })
        val emojiPositions=mutableSetOf<Int>()
        for(mode in listOf("face","eyes","cheeks","top")){
            val effect=StoryEffect(emoji="😎",placement=mode)
            render(effect,emptyList())
            assertTrue(pixels.all { it==0 })
            render(effect,faces)
            assertTrue(pixels.any { it!=0 })
            assertTrue(emojiPositions.add(pixels.contentHashCode()))
            render(effect.copy(auto=false),emptyList())
            assertTrue(pixels.any { it!=0 })
        }
        assertEquals(36,faceEmoji.toSet().size)
        assertEquals(12,stampLabels.size)
        for(icon in stampLabels.keys)assertTrue(stampPng(icon).size>1000)
        bitmap.recycle()
    }
}
