package com.socialnet.mobile

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.io.IOException
import java.util.UUID

class VkImportStateTest {
 private val upload=VkUpload("101",File("first.audio"),"Песня","Группа")
 private val first=UUID.randomUUID().toString()

 @Test fun missingResponseDoesNotBlockRetry()=runBlocking {
  for(failure in listOf(IOException(),CancellationException())){
   val receipt=VkImportReceipt()
   assertSame(failure,runCatching{receipt.resolve(upload){throw failure}}.exceptionOrNull())
   assertEquals(first,receipt.resolve(upload){first})
  }
 }
 @Test fun ignoreMalformedReceipts()=runBlocking {
  val receipt=VkImportReceipt()
  assertTrue(runCatching{receipt.resolve(upload){"pending"}}.isFailure)
  assertEquals(first,receipt.resolve(upload){first})
 }
 @Test fun coverRetryReusesIdOnlyForSameUpload()=runBlocking {
  for(changed in listOf(upload.copy(file=File("second.audio")),upload.copy(account="102"),
   upload.copy(title="Другая"),upload.copy(artist="Другой"))){
   val receipt=VkImportReceipt()
   assertEquals(first,receipt.resolve(upload){first})
   assertEquals(first,receipt.resolve(upload.copy()){error("Repeated audio upload")})
   val next=UUID.randomUUID().toString()
   assertEquals(next,receipt.resolve(changed){next})
  }
 }
 @Test fun catalogListPreservesVersionsAndDeduplicates(){
  val entry=MusicTransferEntry("Группа, Артист","Песня — Remix")
  val next=MusicTransferEntry("Второй","Трек")
  assertEquals(listOf(entry,next),parseTransferList(vkTransferText(listOf(entry,entry,next))))
 }
 @Test fun ambiguousOrInvalidListsNeverStartSearch(){
  for(entry in listOf(MusicTransferEntry("Группа — А","Б"),MusicTransferEntry("А","https://example.org"),
   MusicTransferEntry("","Б"),MusicTransferEntry("А","Б\nВ — Г"))){
   assertTrue(runCatching{vkTransferText(listOf(entry))}.isFailure)
  }
  val row=MusicTransferEntry("И","П")
  assertEquals(200,parseTransferList(vkTransferText(List(200){row.copy(title=it.toString())})).size)
  assertTrue(runCatching{vkTransferText(List(201){row})}.isFailure)
 }
}
