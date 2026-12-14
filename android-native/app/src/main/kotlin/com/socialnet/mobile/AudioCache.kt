package com.socialnet.mobile

import java.io.File
import java.util.UUID
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import org.json.JSONObject

/** Persistent, account-scoped cache; manual downloads use a different directory. */
internal class AudioCache(private val root:File){
 init{root.mkdirs()}
 private fun key(track:JSONObject)=UUID.fromString(track.getString("id")).toString()
 fun audio(track:JSONObject):File?=runCatching{val id=key(track);File(root,"$id.audio").takeIf{it.isFile&&File(root,"$id.json").isFile}?.also{it.setLastModified(System.currentTimeMillis())}}.getOrNull()
 fun tracks()=root.listFiles()?.filter{it.extension=="json"}?.mapNotNull{runCatching{JSONObject(it.readText()).takeIf{t->File(root,key(t)+".audio").isFile}}.getOrNull()}?:emptyList()
 fun bytes()=root.listFiles()?.filter{it.isFile}?.sumOf{it.length()}?:0L
 fun maintain(limit:Long) {
  pruneInterruptedAudio(root,System.currentTimeMillis())
  trim(cacheBudget(root.usableSpace,bytes(),limit))
 }
 fun clear(){root.listFiles()?.filter{it.isFile}?.forEach{it.delete()}}
 fun trim(limit:Long){var size=bytes();root.listFiles()?.filter{it.extension=="audio"}?.sortedBy{it.lastModified()}?.forEach{file->if(size>limit){val meta=File(root,file.nameWithoutExtension+".json");val removed=file.length()+meta.length();if(file.delete()){meta.delete();size-=removed}}}}
 suspend fun save(track:JSONObject,limit:Long,download:suspend(File)->Unit){
  if(audio(track)!=null)return
  val remaining=root.usableSpace-CACHE_RESERVE
  if(remaining<MAX_CACHE_DOWNLOAD)trim((bytes()+remaining-MAX_CACHE_DOWNLOAD).coerceAtLeast(0L))
  check(root.usableSpace>=CACHE_RESERVE+MAX_CACHE_DOWNLOAD){"Мало места для кэша"}
  val id=key(track);val temp=File(root,"$id.part")
  try{download(temp);currentCoroutineContext().ensureActive();require(temp.length() in 1..limit){"Трек превышает лимит кэша"};check(temp.renameTo(File(root,"$id.audio")));val meta=android.util.AtomicFile(File(root,"$id.json"));val out=meta.startWrite();try{out.write(track.toString().toByteArray());meta.finishWrite(out)}catch(e:Exception){meta.failWrite(out);throw e};trim(cacheBudget(root.usableSpace,bytes(),limit))}finally{temp.delete()}
 }
}
