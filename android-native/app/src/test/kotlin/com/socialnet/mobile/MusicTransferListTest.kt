package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicTransferListTest {
 @Test fun queryFitsServerAndKeepsShortTitlesSearchable(){
  assertEquals("artist x",transferQuery(MusicTransferEntry("Artist","X")))
  assertEquals("a b",transferQuery(MusicTransferEntry("A","B")))
  val long=transferQuery(MusicTransferEntry("Artist","😀".repeat(100)))
  assertEquals(64,long.codePointCount(0,long.length));assertFalse(Character.isHighSurrogate(long.last()))
  assertEquals(64,transferQuery(MusicTransferEntry("A".repeat(100),"X")).length)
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
