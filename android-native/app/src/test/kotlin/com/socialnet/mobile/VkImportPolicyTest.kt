package com.socialnet.mobile
import org.junit.Assert.*
import org.junit.Test
class VkImportPolicyTest {
 @Test fun sourceBoundaries(){
  assertTrue(VkImportPolicy.media("https://a.vkuseraudio.net/song.m4a"))
  assertTrue(VkImportPolicy.manifest("https://vd1.okcdn.ru/music.mpd?token=example"))
  for(url in listOf("http://a.vkuseraudio.net/a.mp3","https://vkuseraudio.net.evil.org/a.mp3","https://u:p@vkuseraudio.net/a.mp3","https://vkuseraudio.net:444/a.mp3","https://127.0.0.1/a.mp3","file:///a.mp3"))assertFalse(url,VkImportPolicy.media(url))
  assertFalse(VkImportPolicy.media("https://a.userapi.com/cover.jpg"))
  assertTrue(VkImportPolicy.media("https://a.userapi.com/cover.jpg",true))
 }
 @Test fun onlyVkLoginPages(){
  assertTrue(VkImportPolicy.navigation("https://id.vk.com/auth"))
  assertFalse(VkImportPolicy.page("https://id.vk.com/auth"))
  assertFalse(VkImportPolicy.navigation("https://vk.com.evil.org/login"))
  assertFalse(VkImportPolicy.navigation("javascript:alert(1)"))
 }
 @Test fun loginFragmentsDoNotRelaxMediaBoundaries(){
  assertTrue(VkImportPolicy.navigation("https://id.vk.ru/auth#step"))
  assertTrue(VkImportPolicy.navigation("https://vk.ru/audio#section"))
  for(url in listOf("https://id.vk.ru.evil.org/auth#step","https://user@id.vk.ru/auth#step","http://id.vk.ru/auth#step","https://id.vk.ru:444/auth#step"))assertFalse(url,VkImportPolicy.navigation(url))
  assertFalse(VkImportPolicy.media("https://a.vkuseraudio.net/song.m4a#step"))
 }
 @Test fun formatAndNames(){
  val bytes=ByteArray(32);"ftyp".toByteArray().copyInto(bytes,4)
  assertEquals("m4a",VkImportPolicy.extension(bytes))
  assertFalse(VkImportPolicy.filename("../artist","track/one","m4a").contains('/'))
  try{VkImportPolicy.extension("<html>error message</html>".toByteArray());fail()}catch(_:IllegalStateException){}
 }
}
