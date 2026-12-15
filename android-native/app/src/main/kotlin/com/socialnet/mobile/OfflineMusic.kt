package com.socialnet.mobile

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.AtomicFile
import androidx.work.*
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import okhttp3.HttpUrl.Companion.toHttpUrl
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

data class MusicDownload(val track:JSONObject, val state:String, val percent:Int, val active:Boolean, val bytes:Long, val reason:String="")

/** App-private, account-scoped audio. A durable request survives WorkManager's terminal-job pruning. */
class OfflineMusic(private val context:Context,val owner:Long) {
 companion object { private val locks=ConcurrentHashMap<String,Mutex>() }
 private val root=File(context.filesDir,"offline-music/$owner").apply{mkdirs()}
 private val requests=File(root,"requests").apply{mkdirs()}
 private val prefs=context.getSharedPreferences("music-downloads",Context.MODE_PRIVATE)
 private val wm=WorkManager.getInstance(context)
 private fun id(track:JSONObject)=UUID.fromString(track.getString("id")).toString()
 private fun name(key:String)="music-$owner-$key"
 private fun lock(key:String)=locks.getOrPut(name(key)){Mutex()}
 var wifiOnly:Boolean
  get()=prefs.getBoolean("wifi-$owner",false)
  private set(value){prefs.edit().putBoolean("wifi-$owner",value).commit()}
 private fun audioFile(key:String)=File(root,"$key.audio")
 private fun hlsFolder(key:String)=File(root,"$key.hls")
 private fun partial(key:String)=File(root,"$key.part")
 private fun File.valid()=isFile && length()>0
 fun audio(track:JSONObject):File?=runCatching {
  val key=id(track)
  if(!File(root,"$key.json").isFile)return@runCatching null
  audioFile(key).takeIf{it.valid()} ?: File(hlsFolder(key),"index.m3u8").takeIf{
   it.valid() && File(it.parentFile,"media.bin").valid()
  }
 }.getOrNull()
 private fun bytes(file:File?)=when {
  file==null -> 0L
  file.extension=="m3u8" -> File(file.parentFile,"media.bin").length()+file.length()
  else -> file.length()
 }
 private fun discard(file:File){
  check(!file.exists()||file.deleteRecursively()){ "Не удалось удалить файл с устройства" }
 }
 fun tracks():List<JSONObject> = root.listFiles()?.filter{it.extension=="json"}?.mapNotNull{runCatching{JSONObject(AtomicFile(it).openRead().bufferedReader().use{r->r.readText()}).takeIf{t->audio(t)!=null}}.getOrNull()}?:emptyList()
 private fun write(file:File,value:JSONObject){val atomic=AtomicFile(file);val out=atomic.startWrite();try{out.write(value.toString().toByteArray());atomic.finishWrite(out)}catch(e:Exception){atomic.failWrite(out);throw e}}
 private fun readRequest(key:String)=runCatching{JSONObject(AtomicFile(File(requests,"$key.json")).openRead().bufferedReader().use{it.readText()})}.getOrNull()
 fun requestedTrack(key:String)=readRequest(UUID.fromString(key).toString())?.optJSONObject("track")
 suspend fun enqueue(track:JSONObject):Boolean=withContext(Dispatchers.IO){
  val key=id(track)
  val mutex=lock(key)
  fun active()=wm.getWorkInfosForUniqueWork(name(key)).get().any{!it.state.isFinished}
  // save() holds this lock throughout the transfer. A second tap must not wait for the file.
  if(mutex.isLocked && active())return@withContext false
  mutex.withLock{
   if(audio(track)!=null || active())return@withLock false
   // Keep only identifiers in WorkManager Data (10 KB limit); covers/lyrics stay on disk.
   val request=OneTimeWorkRequestBuilder<MusicDownloadWorker>()
    .setInputData(workDataOf("owner" to owner,"track_id" to key))
    .setConstraints(Constraints.Builder().setRequiredNetworkType(if(wifiOnly)NetworkType.UNMETERED else NetworkType.CONNECTED).setRequiresStorageNotLow(true).build())
    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS)
    .addTag("music-download").addTag(name(key)).build()
   write(File(requests,"$key.json"),JSONObject().put("track",track).put("work_id",request.id.toString()))
   wm.enqueueUniqueWork(name(key),ExistingWorkPolicy.KEEP,request).result.get()
   true
  }
 }
 suspend fun cancel(track:JSONObject)=withContext(Dispatchers.IO){wm.cancelUniqueWork(name(id(track))).result.get();Unit}
 suspend fun remove(track:JSONObject)=withContext(Dispatchers.IO){
  val key=id(track);cancel(track)
  lock(key).withLock{
   listOf(audioFile(key),hlsFolder(key),partial(key),File(root,"$key.json"),File(requests,"$key.json")).forEach(::discard)
  };Unit
 }
 suspend fun dismissUnfinished(track: JSONObject) = withContext(Dispatchers.IO) {
  val key = id(track)
  lock(key).withLock {
   // A row may have finished between rendering and tapping. Never delete playable audio here.
   if (audio(track) == null && wm.getWorkInfosForUniqueWork(name(key)).get().all { it.state.isFinished }) {
    discard(File(requests, "$key.json"))
    discard(partial(key))
   }
  }
 }
 suspend fun setWifiOnly(value:Boolean)=withContext(Dispatchers.IO){
  wifiOnly=value
  // Requeue only unfinished work: a changed constraint must stop an active cellular download too.
  val active=wm.getWorkInfosByTag("music-download").get().filter{!it.state.isFinished}.mapNotNull{info->
   val tag=info.tags.firstOrNull{it.startsWith("music-$owner-")}?:return@mapNotNull null
   val key=tag.removePrefix("music-$owner-")
   requestedTrack(key)?:JSONObject().put("id",key).put("title","Трек из предыдущей очереди")
  }.distinctBy{it.optString("id")}
  active.forEach{cancel(it)};active.forEach{enqueue(it)}
 }
 fun rows(infos:List<WorkInfo>):List<MusicDownload>{
  val saved=requests.listFiles()?.filter{it.extension=="json"}?.mapNotNull{readRequest(it.nameWithoutExtension)}?:emptyList()
  val savedIDs=saved.mapNotNull{it.optJSONObject("track")?.optString("id")}.toSet()
  val legacy=infos.filter{!it.state.isFinished}.mapNotNull{info->
   val tag=info.tags.firstOrNull{it.startsWith("music-$owner-")}?:return@mapNotNull null
   val key=tag.removePrefix("music-$owner-");if(key in savedIDs)return@mapNotNull null
   JSONObject().put("track",JSONObject().put("id",key).put("title","Трек из предыдущей очереди")).put("work_id",info.id.toString())
  }
  val jobs=saved+legacy
  val byId=infos.associateBy{it.id.toString()}
  val rows=jobs.mapNotNull{job->
   val track=job.optJSONObject("track")?:return@mapNotNull null
   val info=byId[job.optString("work_id")];val file=audio(track)
   val active=info!=null&&!info.state.isFinished
   val state=when{
    file!=null->"Скачано"
    info?.state==WorkInfo.State.RUNNING->"Скачивается"
    active->if(wifiOnly)"Ожидание Wi-Fi / повтора"else "В очереди / ожидание сети"
    info?.state==WorkInfo.State.FAILED->"Ошибка"
    info?.state==WorkInfo.State.CANCELLED->"Отменено"
    info?.state==WorkInfo.State.SUCCEEDED->"Файл отсутствует"
    else->"Не загружено"
   }
   MusicDownload(track,state,if(file!=null)100 else info?.progress?.getInt("percent",0)?.coerceIn(0,100)?:0,active,bytes(file),info?.outputData?.getString("error").orEmpty())
  }
  val known=rows.map{it.track.optString("id")}.toSet()
  return (rows+tracks().filter{it.optString("id") !in known}.map{MusicDownload(it,"Скачано",100,false,bytes(audio(it)))})
   .sortedWith(compareByDescending<MusicDownload>{it.active}.thenBy{it.track.optString("title").lowercase()})
 }
 suspend fun save(track:JSONObject,api:SocialnetApi,progress:suspend(Int)->Unit)=withContext(Dispatchers.IO){
  val key=id(track)
  lock(key).withLock{
   if(audio(track)!=null)return@withLock
   val temp=partial(key)
   discard(temp) // Also recover a staging directory left after process death.
   val url=track.getString("url")
   val hls=isMusicStream(url,track.optString("mime"))
   val dest=if(hls)hlsFolder(key) else audioFile(key)
   fun checkNetwork(){
    if(wifiOnly&&!hasUnmeteredWifi(context))throw java.io.IOException("Ожидание Wi-Fi")
   }
   suspend fun checkOwner(){
    check(MobileSync.get(context).cached().optJSONObject("user")?.optLong("id")==owner){"Аккаунт изменился"}
   }
   try{
    currentCoroutineContext().ensureActive()
    checkNetwork()
    if(hls){
     val source=(BuildConfig.SERVER_URL.trimEnd('/')+api.mediaPath(url)).toHttpUrl()
     var auth=api.mediaHeaders(url)
     OfflineHls(api.networkClient(),{ refresh ->
      if(refresh){
       checkOwner()
       auth=api.mediaHeaders(url,forceRefresh=true)
      }
      auth
     },::checkNetwork).save(source,temp,progress)
    }else api.downloadAudio(url,temp){percent->
     checkNetwork()
     progress(percent)
    }
    checkOwner()
    currentCoroutineContext().ensureActive()
    checkNetwork()
    discard(audioFile(key))
    discard(hlsFolder(key))
    write(File(root,"$key.json"),track)
    check(temp.renameTo(dest)){"Не удалось сохранить трек"}
   }finally{temp.deleteRecursively()}
  }
 }
}

internal fun hasUnmeteredWifi(context:Context):Boolean {
 val cm=context.getSystemService(ConnectivityManager::class.java)
 val caps=cm.getNetworkCapabilities(cm.activeNetwork)?:return false
 return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)&&caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
}

class MusicDownloadWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params){
 override suspend fun doWork():Result=withContext(Dispatchers.IO){
  try{
   val sync=MobileSync.get(applicationContext);val owner=inputData.getLong("owner",0)
   if(owner<=0||sync.cached().optJSONObject("user")?.optLong("id")!=owner||!sync.api.hasSession())return@withContext Result.failure(workDataOf("error" to "Войдите в аккаунт, запустивший загрузку"))
   val store=OfflineMusic(applicationContext,owner)
   if(store.wifiOnly&&!hasUnmeteredWifi(applicationContext))return@withContext Result.retry()
   // The legacy payload remains readable for work enqueued by the preceding app version.
   val old=inputData.getString("track")?.let{JSONObject(it)}
   val key=inputData.getString("track_id")?:old?.getString("id")?:return@withContext Result.failure()
   val track=sync.api.request("/tracks/${UUID.fromString(key)}",allowOffline=false)
   check(UUID.fromString(track.getString("id"))==UUID.fromString(key)){"Сервер вернул другой трек"}
   check(sync.cached().optJSONObject("user")?.optLong("id")==owner){"Аккаунт изменился"}
   store.save(track,sync.api){setProgress(workDataOf("percent" to it))}
   Result.success()
  }catch(e:CancellationException){throw e}catch(e:Exception){
   if((e is java.io.IOException||e is ApiFailure&&(e.status==429||e.status>=500))&&runAttemptCount<5)Result.retry()
   else Result.failure(workDataOf("error" to when{e is ApiFailure->"Сервер вернул ${e.status}. Повторите позже или проверьте доступ к треку.";e is java.io.IOException->"Не удалось завершить загрузку. Проверьте сеть и повторите.";else->(e.message?:"Ошибка скачивания").take(180)}))
  }
 }
}
