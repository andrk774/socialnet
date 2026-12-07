package com.socialnet.mobile

import android.content.Context
import java.io.*
import java.util.UUID

// Private synthetic upload only: never sends a message to another account.
suspend fun verifyChatVideo(context:Context,assets:android.content.res.AssetManager):String {
 val api=MobileSync.get(context).api
 api.request("/users/me")
 val id=UUID.randomUUID().toString();val file=File(context.cacheDir,"qa-video-$id.enc")
 val cipher=LocalStorageCipher("socialnet_outbox_v1");val binding={n:Int->("qa-chat-video-$id-$n").toByteArray()}
 try {
  val clip=assets.open("upload-check.mp4").use{it.readBytes()}
  val padding=11*1024*1024
  val header=java.nio.ByteBuffer.allocate(8).putInt(padding+8).put("free".toByteArray()).array()
  val zeros=object:InputStream(){var left=padding;override fun read():Int=if(left-->0)0 else -1;override fun read(b:ByteArray,off:Int,len:Int):Int{if(left<=0)return -1;val n=minOf(left,len);java.util.Arrays.fill(b,off,off+n,0.toByte());left-=n;return n}}
  val input=SequenceInputStream(java.util.Collections.enumeration(listOf(clip.inputStream(),header.inputStream(),zeros)))
  val size=input.use{source->file.outputStream().use{out->AttachmentChunks.store(source,out,50L*1024*1024){bytes,n->cipher.encrypt(bytes,binding(n))}}}
  val result=api.uploadAttachment("/video-messages","socialnet-qa.mp4","video/mp4",size){out->file.inputStream().use{source->AttachmentChunks.restore(source,out,size){bytes,n->cipher.decrypt(bytes,binding(n))}}}
  check(result.optInt("duration_sec") in 1..60)
  val downloaded=api.download(result.getString("url"));check(downloaded.size>100)
  return "PASS: encrypted 11 MiB attachment reopened, streamed to private video endpoint, processed and downloaded with authentication. No chat message sent."
 }finally{file.delete()}
}
