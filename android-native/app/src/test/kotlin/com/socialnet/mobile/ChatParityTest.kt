package com.socialnet.mobile
import org.junit.Assert.*
import org.junit.Test

class ChatParityTest {
 @Test fun refreshRetainsOlderPagesAndReplacesEditedMessages(){
  val older=(1L..80L).map{Line(it,"old-$it","")}
  val incoming=(50L..100L).map{Line(it,"new-$it","")}
  val result=mergeChatLines(older,incoming)
  assertEquals((1L..100L).toList(),result.map{it.id})
  assertEquals("old-49",result[48].body)
  assertEquals("new-50",result[49].body)
  assertEquals(100,result.size)
 }
 @Test fun olderPageCannotDuplicateBoundary(){
  val result=mergeChatLines(listOf(Line(3,"three",""),Line(4,"four","")),listOf(Line(2,"two",""),Line(3,"three","")))
  assertEquals(listOf(2L,3L,4L),result.map{it.id})
 }
 @Test fun recordedAudioUsesVoiceEndpointAndVideoStillUsesVideoEndpoint(){
  assertEquals("/voice",attachmentKind("audio/mp4","recording.m4a").route)
  assertEquals("voice",attachmentKind("audio/mpeg","voice.mp3").kind)
  assertEquals("/video-messages",attachmentKind("video/mp4","recording.mp4").route)
 }
 @Test fun dailyMusicSeedIsStableAndChangesWithDay(){
  assertEquals(discoveryScore("track","42:2026-12-03"),discoveryScore("track","42:2026-12-03"))
  assertNotEquals(discoveryScore("track","42:2026-12-03"),discoveryScore("track","42:2026-12-04"))
  assertTrue(discoveryScore("track","42:2026-12-03") in 0..0xffffffffL)
 }
}
