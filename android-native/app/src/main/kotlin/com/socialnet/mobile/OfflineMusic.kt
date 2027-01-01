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

data class MusicDownload(val track:JSONObject, val state:String, val percent:Int, val active:Boolean, val bytes:Long, val reason:String="",val paused:Boolean=false,val priority:Boolean=false)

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
 suspend fun enqueue(track:JSONObject,priority:Boolean=false):Boolean=withContext(Dispatchers.IO){
  val key=id(track)
  val mutex=lock(key)
  fun active()=wm.getWorkInfosForUniqueWork(name(key)).get().any{!it.state.isFinished}
  // save() holds this lock throughout the transfer. A second tap must not wait for the file.
  if(mutex.isLocked && active())return@withContext false
  mutex.withLock{
   if(audio(track)!=null || active())return@withLock false
   // Keep only identifiers in WorkManager Data (10 KB limit); covers/lyrics stay on disk.
   val request=OneTimeWorkRequestBuilder<MusicDownloadWorker>()
    .setInputData(workDataOf("owner" to owner,"track_id" to key,"priority" to priority))
    .apply { if(priority && android.os.Build.VERSION.SDK_INT>=31) setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST) }
    .setConstraints(Constraints.Builder().setRequiredNetworkType(if(wifiOnly)NetworkType.UNMETERED else NetworkType.CONNECTED).setRequiresStorageNotLow(true).build())
    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS)
    .addTag("music-download").addTag(name(key)).build()
   val file=File(requests,"$key.json")
   val old=readRequest(key)
   write(file,JSONObject().put("track",track).put("work_id",request.id.toString()).put("priority",priority))
   if(old?.optBoolean("paused")==true) MusicDownloadNotifications.cancel(context,owner,key)
   try { wm.enqueueUniqueWork(name(key),ExistingWorkPolicy.KEEP,request).result.get() }
   catch(e:Exception){ if(old!=null) write(file,old); throw e }
   true
  }
 }
 suspend fun pause(track:JSONObject, expected:String?=null, notify:Boolean=true):Boolean=withContext(Dispatchers.IO){
  val key=id(track)
  val job=readRequest(key)?:return@withContext false
  if(job.optBoolean("paused") || (expected!=null&&job.optString("work_id")!=expected))return@withContext false
  val info=wm.getWorkInfosForUniqueWork(name(key)).get().firstOrNull{
   !it.state.isFinished && it.id.toString()==job.optString("work_id")
  }?:return@withContext false
  wm.cancelWorkById(info.id).result.get()
  lock(key).withLock {
   if(audio(track)!=null||readRequest(key)?.optString("work_id")!=info.id.toString())return@withLock false
   val percent=info.progress.getInt("percent",0).coerceIn(0,99)
   write(File(requests,"$key.json"),job.put("paused",true).put("percent",percent))
   MusicDownloadNotifications.cancel(context,owner,key)
   if(notify)MusicDownloadNotifications(context,owner,key,info.id.toString()).paused(track,percent)
   true
  }
 }
 suspend fun resume(track:JSONObject,priority:Boolean=false,expected:String?=null):Boolean=withContext(Dispatchers.IO){
  val job=readRequest(id(track))?:return@withContext false
  if(!job.optBoolean("paused")||(expected!=null&&job.optString("work_id")!=expected))return@withContext false
  enqueue(track,priority||job.optBoolean("priority"))
 }
 suspend fun prioritize(track:JSONObject){
  if(pause(track,notify=false)) resume(track,priority=true)
 }
 suspend fun cancel(track:JSONObject)=withContext(Dispatchers.IO){
  val key=id(track)
  wm.cancelUniqueWork(name(key)).result.get()
  lock(key).withLock {
   val job=readRequest(key)
   if(job?.optBoolean("paused")==true)write(File(requests,"$key.json"),job.put("paused",false))
   discard(partial(key))
   discard(partial(key).musicValidator())
   MusicDownloadNotifications.cancel(context,owner,key)
  }
 }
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
    MusicDownloadNotifications.cancel(context, owner, key)
    discard(File(requests, "$key.json"))
    discard(partial(key))
    discard(partial(key).musicValidator())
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
  val restart=active.filter{pause(it,notify=false)}
  restart.forEach{resume(it)}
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
   val paused=file==null&&job.optBoolean("paused")
   val active=file==null&&!paused&&info!=null&&!info.state.isFinished
   val state=when{
    file!=null->"Скачано"
    paused->"На паузе"
    info?.state==WorkInfo.State.RUNNING && info.progress.getBoolean("started",false)->"Скачивается"
    active->if(wifiOnly)"Ожидание Wi-Fi / повтора"else "В очереди / ожидание сети"
    info?.state==WorkInfo.State.FAILED->"Ошибка"
    info?.state==WorkInfo.State.CANCELLED->"Отменено"
    info?.state==WorkInfo.State.SUCCEEDED->"Файл отсутствует"
    else->"Не загружено"
   }
   val percent=when { file!=null->100; paused->job.optInt("percent"); else->info?.progress?.getInt("percent",0)?:0 }
   MusicDownload(track,state,percent.coerceIn(0,100),active,bytes(file),info?.outputData?.getString("error").orEmpty(),paused,(active||paused)&&job.optBoolean("priority"))
  }
  val known=rows.map{it.track.optString("id")}.toSet()
  return (rows+tracks().filter{it.optString("id") !in known}.map{MusicDownload(it,"Скачано",100,false,bytes(audio(it)))})
   .sortedWith(compareByDescending<MusicDownload>{it.active}.thenByDescending{it.paused}.thenByDescending{it.priority}.thenBy{it.track.optString("title").lowercase()})
 }
 suspend fun save(track:JSONObject,api:SocialnetApi,progress:suspend(Int)->Unit)=withContext(Dispatchers.IO){
  val key=id(track)
  lock(key).withLock{
   if(audio(track)!=null)return@withLock
   val temp=partial(key)

   val url=track.getString("url")
   val hls=isMusicStream(url,track.optString("mime"))
   val dest=if(hls)hlsFolder(key) else audioFile(key)
   if(temp.exists() && temp.isDirectory!=hls) { discard(temp); discard(temp.musicValidator()) }
   val sync=MobileSync.get(context)
   fun checkNetwork(){
    check(sync.api===api){"Аккаунт изменился"}
    if(wifiOnly&&!hasUnmeteredWifi(context))throw java.io.IOException("Ожидание Wi-Fi")
   }
   suspend fun checkOwner(){
    check(sync.cached().optJSONObject("user")?.optLong("id")==owner&&sync.api===api){"Аккаунт изменился"}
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
    }else api.downloadAudio(url,temp,resume=true){percent->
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
    temp.musicValidator().delete()
   }catch(e:Exception){
    // Cancellation can represent a pause or WorkManager changing constraints.
    // Only explicit cancellation purges a resumable transfer.
    if(currentCoroutineContext().isActive && e !is java.io.IOException){
     temp.deleteRecursively()
     temp.musicValidator().delete()
    }
    throw e
   }
  }
 }
}

internal fun hasUnmeteredWifi(context:Context):Boolean {
 val cm=context.getSystemService(ConnectivityManager::class.java)
 val caps=cm.getNetworkCapabilities(cm.activeNetwork)?:return false
 return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)&&caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
}

class MusicDownloadWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params){
 companion object { private val slots=MusicSlots() }
 override suspend fun doWork():Result = slots.withSlot(inputData.getBoolean("priority",false)) { transfer() }
 private suspend fun transfer():Result=withContext(Dispatchers.IO){
  var notice:MusicDownloadNotifications?=null
  try{
   val sync=MobileSync.get(applicationContext);val owner=inputData.getLong("owner",0)
   // The legacy payload remains readable for work enqueued by the preceding app version.
   val raw=inputData.getString("track_id")?:inputData.getString("track")?.let{JSONObject(it).getString("id")}?:return@withContext Result.failure()
   val key=UUID.fromString(raw).toString()
   val notifications=MusicDownloadNotifications(applicationContext,owner,key,id.toString())
   notice=notifications
   val api=sync.api
   fun hasSession()=api===sync.api&&api.hasSession()
   if(owner<=0||sync.cached().optJSONObject("user")?.optLong("id")!=owner||!hasSession())return@withContext Result.failure(workDataOf("error" to "Войдите в аккаунт, запустивший загрузку"))
   val store=OfflineMusic(applicationContext,owner)
   if(store.wifiOnly&&!hasUnmeteredWifi(applicationContext))return@withContext Result.retry()
   val track=api.request("/tracks/$key",allowOffline=false)
   check(UUID.fromString(track.getString("id")).toString()==key){"Сервер вернул другой трек"}
   check(sync.cached().optJSONObject("user")?.optLong("id")==owner&&hasSession()){"Аккаунт изменился"}
   currentCoroutineContext().ensureActive()
   setProgress(workDataOf("started" to true))
   notifications.start(track)
   store.save(track,api){percent->
    check(hasSession()){"Аккаунт изменился"}
    setProgress(workDataOf("percent" to percent,"started" to true))
    notifications.progress(percent)
   }
   currentCoroutineContext().ensureActive()
   if(!isStopped&&hasSession()&&store.audio(track)!=null&&sync.cached().optJSONObject("user")?.optLong("id")==owner)notifications.complete()
   Result.success()
  }catch(e:CancellationException){throw e}catch(e:Exception){
   if((e is java.io.IOException||e is ApiFailure&&(e.status==429||e.status>=500))&&runAttemptCount<5)Result.retry()
   else Result.failure(workDataOf("error" to when{e is ApiFailure->"Сервер вернул ${e.status}. Повторите позже или проверьте доступ к треку.";e is java.io.IOException->"Не удалось завершить загрузку. Проверьте сеть и повторите.";else->(e.message?:"Ошибка скачивания").take(180)}))
  }finally{notice?.close()}
 }
}
