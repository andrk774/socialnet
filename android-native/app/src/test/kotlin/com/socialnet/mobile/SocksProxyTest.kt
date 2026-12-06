package com.socialnet.mobile

import java.net.ServerSocket
import java.net.SocketTimeoutException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.Assert.*
import org.junit.Test

class SocksProxyTest {
 @Test fun connectsThroughSocks5() {
  ServerSocket(0).use { server ->
   val executor=Executors.newSingleThreadExecutor()
   try {
    val peer=executor.submit<Int> {
     server.accept().use { socket ->
      socket.soTimeout=5000
      val input=java.io.DataInputStream(socket.getInputStream());val output=socket.getOutputStream()
      assertEquals(5,input.readUnsignedByte())
      val methods=ByteArray(input.readUnsignedByte());input.readFully(methods)
      assertTrue(methods.contains(0));output.write(byteArrayOf(5,0));output.flush()
      assertEquals(5,input.readUnsignedByte());assertEquals(1,input.readUnsignedByte());input.readUnsignedByte()
      when(input.readUnsignedByte()) {
       1 -> input.readFully(ByteArray(4))
       3 -> input.readFully(ByteArray(input.readUnsignedByte()))
       4 -> input.readFully(ByteArray(16))
       else -> error("Unexpected address type")
      }
      val port=input.readUnsignedShort()
      output.write(byteArrayOf(5,0,0,1,127,0,0,1,0,80));output.flush()
      val reader=input.bufferedReader();while(!reader.readLine().isNullOrEmpty()){}
      output.write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nOK".toByteArray());output.flush()
      port
     }
    }
    val client=OkHttpClient.Builder().proxy(SocksServer("test","Test","127.0.0.1",server.localPort).proxy()).callTimeout(5,TimeUnit.SECONDS).build()
    client.newCall(Request.Builder().url("http://example.test:8765/").build()).execute().use { assertEquals("OK",it.body.string()) }
    assertEquals(8765,peer.get(5,TimeUnit.SECONDS).toInt())
    client.connectionPool.evictAll()
   } finally { executor.shutdownNow() }
  }
 }
 @Test fun failedProxyDoesNotConnectDirectly() {
  val closedPort=ServerSocket(0).use { it.localPort }
  ServerSocket(0).use { destination ->
   destination.soTimeout=300
   val client=OkHttpClient.Builder().proxy(SocksServer("test","Test","127.0.0.1",closedPort).proxy()).retryOnConnectionFailure(false).callTimeout(2,TimeUnit.SECONDS).build()
   try { client.newCall(Request.Builder().url("http://127.0.0.1:${destination.localPort}/").build()).execute().close();fail("Expected connection failure") }
   catch(expected:java.io.IOException) {}
   try { destination.accept().close();fail("Direct connection must not occur") }
   catch(expected:SocketTimeoutException) {}
  }
 }
}
