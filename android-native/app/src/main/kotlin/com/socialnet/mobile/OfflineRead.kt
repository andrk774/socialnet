package com.socialnet.mobile

internal class OfflineRead(
 private val read:(String)->ByteArray?,
 private val write:(String,ByteArray)->Unit,
 private val remove:(String)->Unit,
 private val now:()->Long=System::currentTimeMillis
) {
 private var retryAt=0L
 fun reset(){retryAt=0}
 fun <T> refresh(fetch:()->T):T=fetch().also{reset()}
 fun get(key:String,fetch:()->ByteArray):ByteArray {
  val saved=read(key)
  if(now()<retryAt)return saved?:throw java.io.IOException("Пока нет сохранённых данных")
  try{return fetch().also{retryAt=0;write(key,it)}}
  catch(e:java.io.IOException){retryAt=now()+5000;return saved?:throw java.io.IOException("Пока нет сохранённых данных",e)}
  catch(e:ApiFailure){
   if(e.status in 500..599){retryAt=now()+5000;return saved?:throw java.io.IOException("Пока нет сохранённых данных",e)}
   if(e.status in listOf(401,403,404))remove(key)
   throw e
  }
 }
}
