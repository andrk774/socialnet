package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test
import java.io.*
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class AttachmentTransferTest {
 private val key=SecretKeySpec(ByteArray(32){it.toByte()},"AES")
 private fun seal(data:ByteArray,index:Int):ByteArray {val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key);c.updateAAD("account-op-$index".toByteArray());return c.iv+c.doFinal(data)}
 private fun open(data:ByteArray,index:Int):ByteArray {val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,data.copyOfRange(0,12)));c.updateAAD("account-op-$index".toByteArray());return c.doFinal(data.copyOfRange(12,data.size))}
 @Test fun videoLargerThanOldLimitSurvivesDiskReopen(){
  val bytes=ByteArray(11*1024*1024+31){(it%251).toByte()};val disk=ByteArrayOutputStream()
  val size=AttachmentChunks.store(bytes.inputStream(),disk,50L*1024*1024,::seal)
  val restored=ByteArrayOutputStream();AttachmentChunks.restore(disk.toByteArray().inputStream(),restored,size,::open);assertArrayEquals(bytes,restored.toByteArray())
 }
 @Test fun corruptedOrTruncatedAttachmentIsRejected(){
  val disk=ByteArrayOutputStream();val size=AttachmentChunks.store(ByteArray(300000){42}.inputStream(),disk,400000,::seal);val bytes=disk.toByteArray()
  assertThrows(Exception::class.java){AttachmentChunks.restore(bytes.copyOf(bytes.size-1).inputStream(),ByteArrayOutputStream(),size,::open)}
  bytes[40]=(bytes[40].toInt() xor 1).toByte();assertThrows(Exception::class.java){AttachmentChunks.restore(bytes.inputStream(),ByteArrayOutputStream(),size,::open)}
 }
 @Test fun sizeAndEmptyErrorsAreNotReportedAsNetwork(){
  val e=assertThrows(IllegalArgumentException::class.java){AttachmentChunks.store(ByteArray(1025).inputStream(),ByteArrayOutputStream(),1024,::seal)}
  assertTrue(mobileOperationError(e).contains("слишком большой"))
  assertThrows(IllegalArgumentException::class.java){AttachmentChunks.store(ByteArray(0).inputStream(),ByteArrayOutputStream(),1024,::seal)}
  assertTrue(mobileOperationError(FileNotFoundException()).contains("Выберите файл"))
 }
 @Test fun videosUsePrivateVideoMessageEndpoint(){
  assertEquals("/video-messages",attachmentKind("video/mp4","movie.mp4").route)
  assertEquals("video",attachmentKind("application/octet-stream","MOVIE.MP4").kind)
  assertEquals("document",attachmentKind("application/pdf","test.pdf").kind)
  assertEquals("photo",attachmentKind("image/jpeg","photo.jpg").kind)
 }
}
