package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicTransferListTest {
 @Test fun recognizesFileFormatAndPastedLists(){
  assertEquals("m3u8",musicListFormat("Road.M3U8","a - title.mp3"))
  assertEquals("json",musicListFormat("","\uFEFF  [ ]"))
  assertEquals("csv",musicListFormat("export","Artist;Title"))
  assertEquals("m3u",musicListFormat("","#EXTM3U"))
  assertEquals("txt",musicListFormat("","A - B"))
 }
 @Test fun enforcesUtf8AndByteLimit(){
  assertEquals("Луна",readMusicList("Луна".byteInputStream()))
  assertEquals(524288,readMusicList("a".repeat(524288).byteInputStream()).length)
  assertTrue(runCatching{readMusicList("я".repeat(262145).byteInputStream())}.isFailure)
  assertTrue(runCatching{readMusicList(byteArrayOf(0xC0.toByte()).inputStream())}.isFailure)
  assertTrue(runCatching{readMusicList("  ".byteInputStream())}.isFailure)
 }
 @Test fun keepsCompleteTitlesIncludingSupplementaryCharacters(){
  val longTitle="Night "+"😀".repeat(194)
  val rows=parseTransferList("A — X\nArtist — "+longTitle)
  assertEquals(listOf("X",longTitle),rows.map{it.title})
  assertTrue(runCatching{parseTransferList("Artist — "+longTitle+"Z")}.isFailure)
 }
 @Test fun parsesAndDeduplicates(){
  val entries=parseTransferList("\uFEFFArtist — Track\r\n\n artist - track \nOther – Song")
  assertEquals(2,entries.size);assertEquals(MusicTransferEntry("Artist","Track"),entries[0])
 }
 @Test fun preservesVersionAndArtistHyphen(){
  assertEquals(MusicTransferEntry("A-ha","Song — Live"),parseTransferList("A-ha — Song — Live").single())
 }
 @Test fun rejectsLinksAndMalformedRows(){
  for(s in listOf("https://open.spotify.com/playlist/123","Artist — https://example.com","missing separator"," — Title","")){
   try{parseTransferList(s);fail(s)}catch(_:IllegalArgumentException){}
  }
 }
 @Test fun boundsInput(){
  for(s in listOf("A — B\n".repeat(201),"x".repeat(64001),"A — "+"b".repeat(201))){
   try{parseTransferList(s);fail("accepted oversized list")}catch(_:IllegalArgumentException){}
  }
 }
}
