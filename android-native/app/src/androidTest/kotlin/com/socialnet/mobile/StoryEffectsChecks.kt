package com.socialnet.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.BitmapFactory

fun verifyStoryEffects():String {
 fun render(effect:StoryEffect,faces:List<StoryFace> = emptyList()):Bitmap=Bitmap.createBitmap(400,600,Bitmap.Config.ARGB_8888).apply{eraseColor(Color.GRAY);drawStoryEffects(Canvas(this),400f,600f,effect,faces)}
 val plain=render(StoryEffect())
 val noFace=render(StoryEffect(mask="glasses",auto=true))
 check(plain.sameAs(noFace)){"Automatic masks must not appear without a face"}
 val face=StoryFace(.5f,.4f,.5f,0f)
 effectNamesForTest().forEach{mask->
  val automatic=render(StoryEffect(mask=mask),listOf(face))
  val manual=render(StoryEffect(mask=mask,x=face.x,y=face.y,size=face.width,auto=false))
  check(automatic.sameAs(manual)){"Preview/export anchor mismatch for $mask"}
  check(!automatic.sameAs(plain)){"Mask did not draw: $mask"}
  val bytes=java.io.ByteArrayOutputStream().use{out->check(automatic.compress(Bitmap.CompressFormat.JPEG,92,out));out.toByteArray()}
  val decoded=BitmapFactory.decodeByteArray(bytes,0,bytes.size)
  check(decoded.width==400&&decoded.height==600){"Wrong export dimensions"}
  automatic.recycle();manual.recycle();decoded.recycle()
 }
 val frame=render(StoryEffect(frame=true));check(!frame.sameAs(plain));frame.recycle()
 val sticker=render(StoryEffect(sticker="⭐"));check(!sticker.sameAs(plain));sticker.recycle()
 plain.recycle();noFace.recycle()
 return "PASS: four masks; automatic/manual anchor equivalence; no face does not draw a mask; JPEG export; frame; sticker. No camera capture or publication performed.\n"
}
private fun effectNamesForTest()=listOf("glasses","cat","crown","hearts")
