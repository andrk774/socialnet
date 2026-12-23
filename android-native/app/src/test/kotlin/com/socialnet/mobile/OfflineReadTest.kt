package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

class OfflineReadTest {
 @Test fun explicitRetryReleasesOtherScreensOnlyAfterNetworkRecovers(){
  val disk=mutableMapOf("first" to "saved lyrics".toByteArray())
  val reader=OfflineRead({disk[it]},{key,bytes->disk[key]=bytes},{disk.remove(it);Unit},{10000L})
  assertEquals("saved lyrics",String(reader.get("first"){throw ApiFailure(503,"Unavailable")}))
  try{reader.refresh{throw IOException("Still offline")};fail()}catch(_:IOException){}
  assertEquals("saved lyrics",String(reader.get("first"){error("Failed retry must keep the cooldown")}))
  assertEquals("fresh lyrics",reader.refresh{"fresh lyrics"})
  // No clock advance: another track must load immediately after a successful retry.
  assertEquals("second track",String(reader.get("second"){"second track".toByteArray()}))
 }
 @Test fun loadsSavedScreenAfterNetworkLossAndRefreshesAfterRecovery(){
  val disk=mutableMapOf<String,ByteArray>();var clock=10000L
  fun reader()=OfflineRead({disk[it]},{key,bytes->disk[key]=bytes},{disk.remove(it);Unit},{clock})
  val initial=reader();initial.get("feed"){"loaded posts".toByteArray()}
  // New reader models app restart; persistent storage remains.
  val reopened=reader()
  assertEquals("loaded posts",String(reopened.get("feed"){throw IOException("network lost")}))
  assertEquals("loaded posts",String(reopened.get("feed"){error("Repeated request during offline cooldown")}))
  try{reopened.get("unopened profile"){error("Should not request")};fail()}catch(e:IOException){assertEquals("Пока нет сохранённых данных",e.message)}
  clock+=5001
  assertEquals("new posts",String(reopened.get("feed"){"new posts".toByteArray()}))
  assertEquals("new posts",String(disk.getValue("feed")))
 }
 @Test fun revokedAccessNeverFallsBackToOldPrivateData(){
  for(status in listOf(401,403,404)){
   val disk=mutableMapOf("private" to "secret".toByteArray())
   val reader=OfflineRead({disk[it]},{key,bytes->disk[key]=bytes},{disk.remove(it);Unit})
   try{reader.get("private"){throw ApiFailure(status,"Denied")};fail()}catch(e:ApiFailure){assertEquals(status,e.status)}
   assertFalse(disk.containsKey("private"))
  }
 }
 @Test fun unavailableServerKeepsLoadedContent(){
  val saved="profile".toByteArray()
  val reader=OfflineRead({saved},{_,_->fail("Should not overwrite cached data")},{fail("Should retain cached data")})
  assertArrayEquals(saved,reader.get("profile"){throw ApiFailure(503,"Unavailable")})
 }
}
