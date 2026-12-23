package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class ImportPageTest {
 private val url="https://m.vk.ru/audio"
 private val start=ImportPage().start(url)
 @Test fun resourceFailureDoesNotFinishOrDisableMusic(){
  val rejected=start.certificateFailed("https://example.org/cover.jpg")
  assertTrue(rejected.loading)
  assertFalse(rejected.ready)
  assertTrue(rejected.finish(url).ready)
  val late=start.finish(url).certificateFailed("https://m.vk.ru/static/player.css")
  assertTrue(late.resourceRejected)
  assertTrue(late.ready)
 }
 @Test fun failingDocumentRemainsBlockedUntilSuccessfulReload(){
  for(failure in listOf(start.certificateFailed(url),start.certificateFailed(null),start.fail("HTTP 503"))){
   assertFalse(failure.finish(url).ready)
   assertFalse(failure.start(url).ready)
   assertTrue(failure.start(url).finish(url).ready)
  }
 }
 @Test fun redirectedAndLoginPages(){
  val login="https://id.vk.ru/auth"
  assertFalse(start.start(login).finish(login).ready)
  assertFalse(start.finish("https://vk.ru/audio").ready)
  assertTrue(start.finish(url+"#playlist").ready)
  assertFalse(start.start(url+"#playlist").certificateFailed(url).finish(url).ready)
 }
}
