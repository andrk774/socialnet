package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class ScreenReadTest {
 @Test fun transientFailureIsRetriedOnceBeforeFallback() {
  for(failure in listOf(java.net.SocketException(),java.net.UnknownHostException(),ApiFailure(502,"gateway"))) {
   var calls=0
   val value=readScreen("/search?q=abc"){if(++calls==1)throw failure else "ok"}
   assertEquals("ok",value)
   assertEquals(2,calls)
  }
  var attempts=0
  val error=runCatching { readScreen<Unit>("/feed"){attempts++;throw java.net.SocketTimeoutException()} }
  assertTrue(error.isFailure)
  assertEquals(2,attempts)
 }
 @Test fun noRepeatOnRejectionCancellationOrAuth() {
  for((path,failure) in listOf("/auth/refresh" to java.net.SocketException(),
    "/feed" to ApiFailure(401,"expired"),"/feed" to ApiFailure(503,"later",true),
    "/feed" to javax.net.ssl.SSLHandshakeException("test"),"/feed" to java.util.concurrent.CancellationException())){
   var attempts=0
   val result=runCatching {readScreen<Unit>(path){attempts++;throw failure}}
   assertSame(failure,result.exceptionOrNull())
   assertEquals(1,attempts)
  }
 }
}
