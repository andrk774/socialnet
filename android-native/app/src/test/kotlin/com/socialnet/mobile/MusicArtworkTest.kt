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
}
