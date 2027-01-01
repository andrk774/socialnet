package com.socialnet.mobile

import android.app.Instrumentation
import android.content.Intent
import android.os.Build
import android.graphics.Bitmap
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.work.WorkManager
import androidx.work.WorkInfo
import com.socialnet.mobile.theme.MangoTheme
import kotlinx.coroutines.*
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.json.JSONArray
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Deterministic HTTP fixtures, actual WorkManager/files/UI; disposable emulator only. */
internal fun verifyMusicLibrary(i:Instrumentation):String {
 check(Build.FINGERPRINT.contains("generic")||Build.MODEL.contains("Emulator")){"Disposable emulator required"}
 val context=i.targetContext;val sync=MobileSync.get(context);val api=sync.api;val owner=99118822L
 check(!api.hasSession()){ "Real account detected; refusing fixture test" }
 runBlocking{check(sync.cached().optJSONObject("user")?.optLong("id") in listOf(null,owner))}
 fun <T> main(f:()->T):T {var r:Result<T>?=null;i.runOnMainSync{r=runCatching(f)};return r!!.getOrThrow()}
 fun await(label:String,f:()->Boolean){repeat(250){if(f())return;Thread.sleep(100)};error(label)}
 val wm=WorkManager.getInstance(context)
 val fields=listOf("routedClient","clientKey","token","cookie").associateWith{SocialnetApi::class.java.getDeclaredField(it).apply{isAccessible=true}}
 api.networkClient();val originals=fields.mapValues{it.value.get(api)}
 val base=BuildConfig.SERVER_URL.trimEnd('/')
 val rows=(1..4).map{n->JSONObject().put("id","10000000-0000-4000-8000-00000000000$n").put("title",listOf("Лето","Ночь","Ветер","Дорога")[n-1]).put("artist",if(n<3)"Море"else "Тестовый исполнитель").put("duration_sec",60+n*10).put("url","$base/qa/library/$n.mp3")}
 val modes=ConcurrentHashMap<Int,String>();val calls=ConcurrentHashMap<Int,AtomicInteger>()
 val payload=ByteArray(32768){(it%127).toByte()}
 var playlist=rows.take(3)
 val user=JSONObject().put("id",owner).put("username","music-library-fixture").put("first_name","QA")
 val fixture=OkHttpClient.Builder().addInterceptor{chain->
  val req=chain.request();val path=req.url.encodedPath;var status=200;var type="application/json";var bytes="{\"items\":[]}".toByteArray()
  when {
   path.startsWith("/qa/library/")->{
    val n=path.substringAfterLast('/').substringBefore('.').toInt();calls.getOrPut(n){AtomicInteger()}.incrementAndGet()
    when(modes[n]){
     "stall"->{while(!chain.call().isCanceled())Thread.sleep(50);throw java.io.IOException("cancelled fixture")}
     "fail"->{status=404;bytes=byteArrayOf()}
     "retry"->{status=429;bytes=byteArrayOf()}
     else->{type="audio/mpeg";bytes=payload}
    }
   }
   path.startsWith("/api/v1/tracks/")->{bytes=rows.first{it.getString("id")==path.substringAfterLast('/')}.toString().toByteArray()}
   path=="/api/v1/users/me"->{bytes=user.toString().toByteArray()}
   path=="/api/v1/users/$owner/music"->{bytes=JSONObject().put("items",JSONArray(rows)).toString().toByteArray()}
   path=="/api/v1/users/$owner/playlists"->{bytes=JSONObject().put("items",JSONArray().put(JSONObject().put("id",7).put("title","Дорога домой").put("track_count",playlist.size))).toString().toByteArray()}
   path=="/api/v1/playlists/7/order"->{val buf=okio.Buffer();req.body!!.writeTo(buf);val ids=JSONObject(buf.readUtf8()).getJSONArray("track_ids");playlist=(0 until ids.length()).map{n->rows.first{it.getString("id")==ids.getString(n)}};status=204;bytes=byteArrayOf()}
   path=="/api/v1/playlists/7"->{bytes=JSONObject().put("id",7).put("owner_id",owner).put("title","Дорога домой").put("tracks",JSONArray(playlist)).toString().toByteArray()}
   path.startsWith("/api/v1/auth/")->{bytes=JSONObject().put("access_token","fixture").put("user",user).toString().toByteArray()}
  }
  Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(status).message("local fixture").header("Content-Length",bytes.size.toString()).body(bytes.toResponseBody(type.toMediaType())).build()
 }.build()
 var activity:MainActivity?=null
 val store=OfflineMusic(context,owner)
 fun infos()=wm.getWorkInfosByTag("music-download").get()
 fun work(n:Int)=wm.getWorkInfosForUniqueWork("music-$owner-${rows[n-1].getString("id")}").get()
 val passed=mutableListOf<String>()
 try {
  fields.getValue("routedClient").set(api,fixture);fields.getValue("clientKey").set(api,api.connectionKey());fields.getValue("token").set(api,"fixture");fields.getValue("cookie").set(api,"fixture")
  runBlocking{sync.activate(user);store.setWifiOnly(false);rows.forEach{store.remove(it)}}
  val large=JSONObject(rows[0].toString()).put("lyrics","lyrics ".repeat(4000))
  runBlocking{check(store.enqueue(large));check(!store.enqueue(large))}
  await("first download"){work(1).any{it.state==WorkInfo.State.SUCCEEDED}}
  check(calls[1]?.get()==1);check(store.audio(rows[0])!!.readBytes().contentEquals(payload))
  check(OfflineMusic(context,owner).rows(infos()).any{it.track.getString("id")==rows[0].getString("id")&&it.bytes==payload.size.toLong()})
  passed+="large metadata outside WorkManager Data; duplicate enqueue; complete bytes; persisted requests"
  store.audio(rows[0])!!.delete();check(store.rows(infos()).first{it.track.getString("id")==rows[0].getString("id")}.state=="Файл отсутствует")
  runBlocking{store.enqueue(rows[0])};await("retry missing file"){work(1).any{it.state==WorkInfo.State.SUCCEEDED}&&calls[1]?.get()==2};check(store.audio(rows[0])!=null)
  modes[2]="fail";runBlocking{store.enqueue(rows[1])};await("404 failure"){work(2).any{it.state==WorkInfo.State.FAILED}}
  check(store.rows(infos()).first{it.track.getString("id")==rows[1].getString("id")}.reason.contains("404"))
  modes.remove(2);runBlocking{store.enqueue(rows[1])};await("retry 404"){work(2).any{it.state==WorkInfo.State.SUCCEEDED}}
  passed+="deleted file detection and re-download; error explanation; retry after 404"
  modes[3]="retry";runBlocking{store.enqueue(rows[2])};await("429 queued with backoff"){work(3).any{it.runAttemptCount>=1&&it.state==WorkInfo.State.ENQUEUED}}
  runBlocking{store.cancel(rows[2])};modes[3]="stall";runBlocking{store.enqueue(rows[2])};await("in-flight download"){calls[3]?.get()==2}
  runBlocking{withTimeout(6000){check(!store.enqueue(rows[2]))}}
  runBlocking{withTimeout(6000){store.remove(rows[2])}};await("cancelled worker"){work(3).any{it.state==WorkInfo.State.CANCELLED}}
  check(store.audio(rows[2])==null);check(File(context.filesDir,"offline-music/$owner").listFiles()!!.none{it.extension=="part"})
  modes.remove(3);runBlocking{store.enqueue(rows[2])};await("retry cancelled"){work(3).any{it.state==WorkInfo.State.SUCCEEDED}}
  passed+="429 controlled backoff; cancellation of blocked HTTP read; no partial files; retry after cancel"
  modes[4]="stall";runBlocking{store.enqueue(rows[3])};await("Wi-Fi reconfiguration fixture"){calls[4]?.get()==1}
  val previous=work(4).single{!it.state.isFinished}.id
  runBlocking{store.setWifiOnly(true)}
  check(store.wifiOnly);check(work(4).any{it.id!=previous&&!it.state.isFinished})
  runBlocking{store.cancel(rows[3]);store.setWifiOnly(false)}
  check(OfflineMusic(context,owner+1).audio(rows[0])==null)
  passed+="Wi-Fi setting persists/requeues running jobs; account isolation"
  val music=main{MusicSession.get(context)};runBlocking{withContext(Dispatchers.Main){music.activate();music.refreshDownloads()}}
  activity=i.startActivitySync(Intent(context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
  fun render(dark:Boolean,center:Boolean=false){main{activity.setContent{MangoTheme(darkTheme=dark){Surface(Modifier.fillMaxSize().systemBarsPadding()){
   val downloads = remember { mutableStateOf(center) }
   if(downloads.value) MusicDownloadCenter(music) { downloads.value = false }
   else MusicPlaylists(api,music,rows,onDownloads={downloads.value=true}){}
  }}}};Thread.sleep(1200)}
  fun find(label:String):AccessibilityNodeInfo? {
   fun walk(n:AccessibilityNodeInfo?):AccessibilityNodeInfo? {if(n==null)return null;if(n.text?.toString()==label||n.contentDescription?.toString()==label)return n;for(j in 0 until n.childCount){walk(n.getChild(j))?.let{return it}};return null}
   return walk(i.uiAutomation.rootInActiveWindow)
  }
  fun click(label:String){await("UI missing: $label"){find(label)!=null};var n=find(label);while(n!=null&&!n.isClickable)n=n.parent;check(n?.performAction(AccessibilityNodeInfo.ACTION_CLICK)==true){"Cannot click $label"};Thread.sleep(650)}
  fun shot(name:String){i.uiAutomation.takeScreenshot().let{bitmap->File(context.getExternalFilesDir(null),"library-$name.png").outputStream().use{bitmap.compress(Bitmap.CompressFormat.PNG,100,it)};bitmap.recycle()}}
  main{activity.setContent{MangoTheme(darkTheme=true){Surface(Modifier.fillMaxSize().systemBarsPadding()){
   val downloads = remember { mutableStateOf(false) }
   if (downloads.value) MusicDownloadCenter(music) { downloads.value = false }
   NativeMusic(api,music,onDownloads={downloads.value=true}){error("Unexpected playback while selecting")}
  }}}}
  fun searchBox(n:AccessibilityNodeInfo?):AccessibilityNodeInfo? {
   if(n==null||n.isEditable)return n
   for(j in 0 until n.childCount)searchBox(n.getChild(j))?.let{return it}
   return null
  }
  await("library search"){searchBox(i.uiAutomation.rootInActiveWindow)!=null}
  check(find("Моя музыка")==null)
  check(find(context.getString(R.string.library_select))==null)
  check(find(context.getString(R.string.library_downloads))==null)
  await("mix header"){find(context.getString(R.string.library_mix))!=null}
  val args=android.os.Bundle().apply{putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,"мОрЕ")}
  check(searchBox(i.uiAutomation.rootInActiveWindow)!!.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,args))
  await("artist filter"){find("Действия: Лето")!=null}
  check(find(context.getString(R.string.library_select))==null)
  check(find(context.getString(R.string.library_downloads))==null)
  click("Меню медиатеки")
  click(context.getString(R.string.library_select));click("Все видимые");check(find("Выбрано: 2")!=null)
  val downloadsBefore=calls.mapValues{it.value.get()}
  click("Скачать выбранные")
  await("duplicate status"){find(context.getString(R.string.library_existing,2))!=null}
  check(calls.mapValues{it.value.get()}==downloadsBefore)
  click("Закрыть загрузки");click("Меню медиатеки");click(context.getString(R.string.library_done))
  click("Меню медиатеки");click(context.getString(R.string.library_downloads))
  check(find("Центр загрузок")!=null)
  passed+="library search, selection, duplicate count and download center"
  render(false);click("Дорога домой");shot("playlist-light")
  click("Выбрать несколько треков");click("Все видимые");check(find("Выбрано: 3")!=null);shot("selection-light")
  render(true,true);shot("downloads-dark");check(find("Центр загрузок")!=null)
  passed+="actual Compose playlist and select-all UI; light playlist/selection and dark download-center screenshots"
  return "PASS music library: "+passed.joinToString("; ")+". HTTP responses are fixtures; no production requests.\n"
 } finally {
  runBlocking{rows.forEach{store.cancel(it)}}
  activity?.let{main{it.finish()}}
  fields.forEach{(name,field)->field.set(api,originals[name])}
  fixture.dispatcher.executorService.shutdown();fixture.connectionPool.evictAll()
 }
}
