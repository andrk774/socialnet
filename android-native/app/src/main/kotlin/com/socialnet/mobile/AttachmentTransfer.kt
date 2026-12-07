package com.socialnet.mobile

import java.io.*

internal data class AttachmentKind(val route:String,val kind:String,val maxBytes:Long)
internal fun attachmentKind(mime:String,name:String):AttachmentKind = when {
 mime.startsWith("audio/") || name.substringAfterLast('.',"").lowercase() in setOf("m4a","aac","ogg","mp3","wav") -> AttachmentKind("/voice","voice",10L*1024*1024)
 mime.startsWith("video/") || name.substringAfterLast('.',"").lowercase() in setOf("mp4","webm","mov","mkv","m4v") -> AttachmentKind("/video-messages","video",50L*1024*1024)
 mime in setOf("image/jpeg","image/png","image/gif") -> AttachmentKind("/media","photo",10L*1024*1024)
 else -> AttachmentKind("/documents","document",50L*1024*1024)
}

// Individually authenticated chunks keep video out of the JSON outbox and bound memory usage.
internal object AttachmentChunks {
 private const val CHUNK=256*1024
 fun store(input:InputStream,output:OutputStream,limit:Long,seal:(ByteArray,Int)->ByteArray):Long {
  val out=DataOutputStream(output);val buffer=ByteArray(CHUNK);var total=0L;var index=0
  while(true){val n=input.read(buffer);if(n<0)break;if(n==0)continue;total+=n
   require(total<=limit){"Файл слишком большой. Максимум ${limit/1024/1024} МБ."}
   val encrypted=seal(buffer.copyOf(n),index++);out.writeInt(encrypted.size);out.write(encrypted)
  }
  require(total>0){"Выбранный файл пуст."};out.flush();return total
 }
 fun restore(input:InputStream,output:OutputStream,size:Long,open:(ByteArray,Int)->ByteArray){
  val stream=DataInputStream(input);var total=0L;var index=0
  while(total<size){val n=stream.readInt();require(n in 1..CHUNK+256){"Повреждено сохранённое вложение."};val encrypted=ByteArray(n);stream.readFully(encrypted)
   val plain=open(encrypted,index++);require(plain.isNotEmpty()&&total+plain.size<=size){"Повреждено сохранённое вложение."};output.write(plain);total+=plain.size
  }
  require(stream.read()==-1){"Повреждено сохранённое вложение."}
 }
}

internal fun mobileOperationError(error:Exception):String = when(error){
 is ApiFailure -> error.message.orEmpty()
 is FileNotFoundException, is SecurityException -> "Не удалось прочитать вложение. Выберите файл заново."
 is java.net.SocketTimeoutException, is InterruptedIOException -> "Передача заняла слишком много времени. Повторите отправку."
 is IOException -> "Не удалось связаться с сервером. Проверьте интернет и VPN."
 is IllegalArgumentException, is IllegalStateException -> error.message ?: "Не удалось подготовить вложение."
 else -> "Не удалось выполнить действие. Попробуйте ещё раз."
}
