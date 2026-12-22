package com.socialnet.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class MusicArtworkTest {
 @Test fun variantsAndOldServers(){
  assertEquals("thumb",selectMusicArtwork(ArtworkVariant.THUMB,"legacy","thumb","large","original"))
  assertEquals("large",selectMusicArtwork(ArtworkVariant.LARGE,"legacy","thumb","large","original"))
  assertEquals("original",selectMusicArtwork(ArtworkVariant.ORIGINAL,"legacy","thumb","large","original"))
  assertEquals("legacy",selectMusicArtwork(ArtworkVariant.LARGE,"legacy","","null",""))
  assertEquals("original",selectMusicArtwork(ArtworkVariant.LARGE,"legacy","thumb","","original"))
 }
 @Test fun decodingDoesNotMakeSmallOrFullScreenArtBlurry(){
  assertEquals(1,artworkSampleSize(68,68,1080))
  assertEquals(1,artworkSampleSize(1600,1600,1080))
  assertEquals(4,artworkSampleSize(8000,8000,1080))
  assertEquals(2,artworkSampleSize(320,320,156))
 }
 @Test fun originalFailureAndInvalidImageFallBackWithoutRepeatingUrls() {
  val urls=artworkUrls(ArtworkVariant.ORIGINAL,"large","thumb","large","full")
  assertEquals(listOf("full","large","thumb"),urls)
  val result=kotlinx.coroutines.runBlocking {
   firstAvailableArt(urls) { when(it) { "full" -> throw java.io.IOException(); "large" -> null; else -> it } }
  }
  assertEquals("thumb",result)
 }
 @Test(expected=kotlinx.coroutines.CancellationException::class)
 fun switchingTracksCancelsFallback() {
  kotlinx.coroutines.runBlocking {
   firstAvailableArt(listOf("full","large")) { if(it=="full")throw kotlinx.coroutines.CancellationException() else it }
  }
 }
}
