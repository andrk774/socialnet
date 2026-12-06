package com.socialnet.mobile

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

data class MeshMessage(val id:String,val time:Long,val alias:String,val text:String,val hops:Int)

/** Small, encrypted room messages; not socialnet account identities or direct messages. */
class MeshProtocol(room:String,password:CharArray,private val clock:()->Long=System::currentTimeMillis) {
 companion object { const val MAX_HOPS=3;const val TTL=600_000L;const val MAX_PACKET=8192 }
 private val key:SecretKeySpec
 private val random=SecureRandom()
 private val seen=linkedMapOf<String,Long>()
 private val pending=linkedMapOf<String,MeshMessage>()
 init {
  require(room.isNotBlank()&&room.length<=64&&password.size>=12&&password.size<=128)
  val spec=PBEKeySpec(password,("socialnet-mesh-v1:"+room).toByteArray(Charsets.UTF_8),120_000,256)
  try{key=SecretKeySpec(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded,"AES")}finally{spec.clearPassword()}
 }
 private fun valid(m:MeshMessage){
  require(m.id==UUID.fromString(m.id).toString())
  require(m.time>=clock()-TTL&&m.time<=clock()+60_000)
  require(m.hops in 0..MAX_HOPS&&m.alias.isNotBlank()&&m.alias.length<=48)
  require(m.text.isNotBlank()&&m.text.toByteArray(Charsets.UTF_8).size<=2000)
 }
 fun create(alias:String,text:String):MeshMessage {
  val m=MeshMessage(UUID.randomUUID().toString(),clock(),alias.trim(),text.trim(),0)
  valid(m);remember(m);return m
 }
 fun encode(m:MeshMessage):ByteArray {
  valid(m)
  val bytes=ByteArrayOutputStream()
  DataOutputStream(bytes).use{it.writeUTF(m.id);it.writeLong(m.time);it.writeUTF(m.alias);it.writeUTF(m.text);it.writeInt(m.hops)}
  val nonce=ByteArray(12).also(random::nextBytes)
  val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key,GCMParameterSpec(128,nonce));c.updateAAD(byteArrayOf(1))
  return byteArrayOf(1)+nonce+c.doFinal(bytes.toByteArray())
 }
 fun receive(packet:ByteArray):MeshMessage? {
  require(packet.size in 30..MAX_PACKET&&packet[0]==1.toByte())
  val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,packet.copyOfRange(1,13)));c.updateAAD(byteArrayOf(1))
  val input=DataInputStream(ByteArrayInputStream(c.doFinal(packet.copyOfRange(13,packet.size))))
  val m=input.use{val result=MeshMessage(it.readUTF(),it.readLong(),it.readUTF(),it.readUTF(),it.readInt());require(it.available()==0);result}
  valid(m);prune();if(seen.containsKey(m.id))return null
  remember(m);return m
 }
 private fun prune(){val oldest=clock()-TTL;seen.entries.removeAll{it.value<oldest};pending.entries.removeAll{it.value.time<oldest}}
 private fun remember(m:MeshMessage){
  prune();require(seen.size<2048){"Слишком много сообщений. Повторите позже."};seen[m.id]=m.time
  if(m.hops<MAX_HOPS)pending[m.id]=m
  while(pending.size>100)pending.remove(pending.keys.first())
 }
 fun relay(m:MeshMessage):ByteArray?=if(m.hops>=MAX_HOPS)null else encode(m.copy(hops=m.hops+1))
 fun backlog():List<ByteArray>{prune();return pending.values.mapNotNull(::relay)}
}
