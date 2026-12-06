package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MeshProtocolTest {
 private fun room(clock:()->Long={1_000_000L})=MeshProtocol("test-room","a-long-room-password".toCharArray(),clock)
 @Test fun relayAcrossThreePhonesAndDeduplicate(){
  val a=room();val b=room();val c=room();val original=a.create("Аня","Привет без интернета")
  val atB=b.receive(a.relay(original)!!)!!;assertEquals(1,atB.hops)
  val atC=c.receive(b.relay(atB)!!)!!;assertEquals(original.text,atC.text);assertEquals(2,atC.hops)
  assertNull(a.receive(c.relay(atC)!!));assertNull(b.receive(a.relay(original)!!))
 }
 @Test fun hopLimit(){val a=room();val m=a.create("a","text").copy(hops=3);assertNull(a.relay(m))}
 @Test fun delayedNeighborReceivesBacklog(){val a=room();a.create("a","text");val b=room();assertEquals("text",b.receive(a.backlog().single())!!.text)}
 @Test fun expiryDropsQueueAndRejectsOldPackets(){var now=1_000_000L;val a=room{now};val packet=a.encode(a.create("a","text"));now+=MeshProtocol.TTL+1;assertTrue(a.backlog().isEmpty());assertThrows(IllegalArgumentException::class.java){room{now}.receive(packet)}}
 @Test fun wrongRoomKeyAndTamperingFail(){val a=room();val bytes=a.encode(a.create("a","secret"));assertThrows(Exception::class.java){MeshProtocol("test-room","another-long-password".toCharArray()).receive(bytes)};bytes[bytes.lastIndex]=(bytes.last().toInt() xor 1).toByte();assertThrows(Exception::class.java){room().receive(bytes)}}
 @Test fun limitsAndVersion(){val a=room();assertThrows(IllegalArgumentException::class.java){a.create("a","я".repeat(1001))};assertThrows(IllegalArgumentException::class.java){a.receive(ByteArray(9000))};assertThrows(IllegalArgumentException::class.java){a.receive(ByteArray(32){2})};assertThrows(IllegalArgumentException::class.java){a.create("","text")}}
 @Test fun randomNonces(){val a=room();val m=a.create("a","same");assertFalse(a.encode(m).contentEquals(a.encode(m)))}
 @Test fun queueIsBounded(){val a=room();repeat(130){a.create("a","message $it")};assertEquals(100,a.backlog().size)}
}
