package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MusicLibraryPolicyTest {
    @Test fun globalSearchAcceptsTwoToSixtyFourCodePoints() {
        check(catalogQueryAllowed(" 48 "))
        check(!catalogQueryAllowed(" 4 "))
        check(catalogQueryAllowed("😀".repeat(64)))
        check(!catalogQueryAllowed("А".repeat(65)))
    }
 private val rows=listOf(MusicLibraryEntry("a","Лето","Море",125),MusicLibraryEntry("b","Ночь","Море",210),MusicLibraryEntry("c","Лето","Другой",65))
 @Test fun searchMatchesAllWordsAcrossTitleAndArtist(){
  assertEquals(listOf("a"),filterMusic(rows,"  МОРЕ   леТО ",MusicOrder.SAVED).map{it.id})
  assertTrue(filterMusic(rows,"зима",MusicOrder.SAVED).isEmpty())
  assertEquals(rows,filterMusic(rows," ",MusicOrder.SAVED))
 }
 @Test fun chooseSearchMatchesByArtistAndTitle(){
  val first=filterMusic(rows,"мОре",MusicOrder.SAVED).map{it.id}.toSet()
  val selected=selectVisibleMusic(emptySet(),first)
  assertEquals(setOf("a","b"),selected)
  val second=filterMusic(rows,"лето",MusicOrder.SAVED).map{it.id}.toSet()
  assertEquals(setOf("a","c"),second)
  assertEquals(setOf("b"),selected-second)
  assertEquals(emptySet<String>(),selectVisibleMusic(selected,first))
 }
 @Test fun uploadPreservesTheTitleWithoutSharingPaths(){
  assertEquals("Музыка в горах.flac",musicUploadName("Музыка в горах.flac","flac"))
  assertEquals("Тест.aac",musicUploadName("Music\\Artist/Тест\r\n.aac",null))
  assertEquals("track.ogg",musicUploadName(null,"ogg"))
  assertEquals("track",musicUploadName("  ",null))
 }
 @Test fun detectStreamsBeforeQueuing(){
  assertTrue(isMusicStream("/mix/track.M3U8?quality=high",""))
  assertTrue(isMusicStream("/mix/live","application/vnd.apple.mpegurl"))
  assertTrue(isMusicStream("/mix/live","audio/x-mpegurl"))
  assertFalse(isMusicStream("/music/file.mp3?list=.m3u8","audio/mpeg"))
 }
 @Test fun sortingIsStableAndDoesNotMutateSavedOrder(){
  assertEquals(listOf("a","c","b"),filterMusic(rows,"",MusicOrder.TITLE).map{it.id})
  assertEquals(listOf("c","a","b"),filterMusic(rows,"",MusicOrder.ARTIST).map{it.id})
  assertEquals(listOf("c","a","b"),filterMusic(rows,"",MusicOrder.DURATION).map{it.id})
  assertEquals(listOf("a","b","c"),rows.map{it.id})
 }
 @Test fun selectAllOnlyTogglesVisibleRows(){
  assertEquals(setOf("hidden","a","b"),selectVisibleMusic(setOf("hidden","a"),setOf("a","b")))
  assertEquals(setOf("hidden"),selectVisibleMusic(setOf("hidden","a","b"),setOf("a","b")))
  assertEquals(setOf("hidden"),selectVisibleMusic(setOf("hidden"),emptySet()))
  assertEquals(emptySet<String>(),toggleMusicSelection(setOf("a"),"a"))
 }
 @Test fun movesRespectBoundsAndPreserveMembership(){
  val ids=listOf("a","b","c")
  assertEquals(listOf("b","a","c"),moveMusic(ids,"b",-1))
  assertEquals(ids,moveMusic(ids,"a",-1));assertEquals(ids,moveMusic(ids,"c",1));assertEquals(ids,moveMusic(ids,"missing",1))
 }
 @Test fun durationHandlesHoursAndInvalidMetadata(){
  assertEquals("6:40",musicDuration(rows.sumOf{it.seconds}));assertEquals("1 ч 1 мин",musicDuration(3661));assertEquals("0:00",musicDuration(-1))
 }
 private val base="https://social.example"
 private val id="12345678-abcd-4000-8000-123456789abc"
 @Test fun fragmentsAreUnambiguousAndBounded(){
  val full=MusicLinks.share(base,id)
  assertEquals("$id?start=5&end=35",MusicLinks.request("$full&end=35&start=5",base))
  assertEquals(5 to 35,MusicLinks.fragment("$id?start=5&end=35",35))
  assertNull(MusicLinks.fragment("$id?start=5&end=35",34))
  for(suffix in listOf("start=5&end=5","start=3&end=94","start=5&start=1&end=35","start=-1&end=30","end=30")) {
   assertEquals(id,MusicLinks.request("$full&$suffix",base))
  }
 }
 @Test fun sharedLinksRoundTrip(){
  val url=MusicLinks.share("$base/",id.uppercase())
  assertEquals("$base/music?track=$id",url);assertEquals(id,MusicLinks.track(url,base))
 }
 @Test fun linksRejectForeignOriginsAndAmbiguousIds(){
  listOf("http://social.example/music?track=$id","https://evil.example/music?track=$id","https://social.example@evil.example/music?track=$id","https://user@social.example/music?track=$id","$base:8443/music?track=$id","$base/music?track=$id&track=$id","$base/music?track=1-1-1-1-1","$base/other?track=$id","$base/music?track=$id#secret","$base/music?track=%XX").forEach{assertNull(it,MusicLinks.track(it,base))}
 }
}
