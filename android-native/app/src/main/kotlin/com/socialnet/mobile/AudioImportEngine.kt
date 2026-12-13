package com.socialnet.mobile

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.*
import okhttp3.*
import org.json.JSONObject
import java.io.File
import java.net.InetAddress
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume

internal data class VkAudio(val file:File,val ext:String,val mime:String,val seconds:Double)

internal suspend fun WebView.json(script:String):JSONObject=withContext(Dispatchers.Main){
 withTimeout(15000){suspendCancellableCoroutine{c->evaluateJavascript("(()=>{try{return {value:($script)}}catch(e){return {error:String(e.message)}}})()") {raw->
  if(c.isActive)c.resume(runCatching{JSONObject(raw)}.getOrElse{JSONObject().put("error","Не удалось прочитать страницу")})
 }}}.also{require(!it.has("error")){it.optString("error")}}
}

/** No cookies, source credentials or SocialNet bearer tokens leave through this client. */
internal class VkImportEngine(private val context:Context) {
 private val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
  .connectTimeout(15,TimeUnit.SECONDS).readTimeout(25,TimeUnit.SECONDS).callTimeout(60,TimeUnit.SECONDS)
  .dns{host->InetAddress.getAllByName(host).toList().also{addresses->require(addresses.isNotEmpty()&&addresses.none{it.isAnyLocalAddress||it.isLoopbackAddress||it.isLinkLocalAddress||it.isSiteLocalAddress||it.isMulticastAddress||(it.address.size==16&&(it.address[0].toInt() and 254)==252)}){"Недопустимый адрес сервера"}}}.build()
 private val ready=CompletableDeferred<Unit>()
 // The stream parser runs in an offline document, never in a signed-in source page.
 private val parser=WebView(context).apply{
  settings.javaScriptEnabled=true;settings.allowFileAccess=false;settings.allowContentAccess=false;settings.blockNetworkLoads=true
  webViewClient=object:WebViewClient(){override fun onPageFinished(v:WebView,u:String){ready.complete(Unit)}}
  loadDataWithBaseURL(null,"<html><body></body></html>","text/html","UTF-8",null)
 }
 private val script=context.assets.open("vk-import/stream-parser.js").bufferedReader().use{it.readText()}
 fun close(){parser.destroy()}
 suspend fun bytes(url:String,limit:Int,cover:Boolean=false,range:LongRange?=null):ByteArray=withContext(Dispatchers.IO){
  require(VkImportPolicy.media(url,cover)){"Источник файла не поддерживается"}
  val request=Request.Builder().url(url).header("Accept-Encoding","identity").apply{if(range!=null)header("Range","bytes=${range.first}-${range.last}")}.build()
  val call=client.newCall(request)
  try{call.execute().use{r->
   require(r.isSuccessful){"Сервер не предоставил файл (HTTP ${r.code})"}
   val length=r.body.contentLength()
   require(length<=limit){"Превышен лимит размера"}
   if(range!=null)require(r.code==206&&r.header("Content-Range").orEmpty().matches(Regex("bytes ${range.first}-${range.last}/(?:[0-9]+|\\*)"))){"Сервер вернул неверный фрагмент"}
   else require(r.code==200){"Получен неполный файл"}
   val out=java.io.ByteArrayOutputStream()
   r.body.byteStream().use{input->val buffer=ByteArray(65536);while(true){currentCoroutineContext().ensureActive();val n=input.read(buffer);if(n<0)break;require(out.size()+n<=limit){"Превышен лимит размера"};out.write(buffer,0,n)}}
   require(out.size()>0&&(length<0||length==out.size().toLong())&&(range==null||out.size().toLong()==range.last-range.first+1)){"Файл получен не полностью"}
   out.toByteArray()
  }}finally{call.cancel()}
 }
 suspend fun audio(source:String,stream:Boolean,status:(String)->Unit):VkAudio {
  val file=withContext(Dispatchers.IO){File.createTempFile("vk-import-",".audio",context.cacheDir)}
  try{
   withTimeout(180000){
    if(!stream){status("Скачивание аудиофайла…");val data=bytes(source,VkImportPolicy.AUDIO_LIMIT);withContext(Dispatchers.IO){file.writeBytes(data)}}
    else {
     withTimeout(15000){ready.await()};var url=source;val visited=mutableSetOf<String>();var plan:JSONObject?=null
     for(depth in 0..4){require(visited.add(url)){"Циклический плейлист"};status("Чтение потока…")
      val manifest=bytes(url,2*1024*1024).toString(Charsets.UTF_8)
      val call="(()=>{ $script; const text=${JSONObject.quote(manifest)}; return text.trim().startsWith('#EXTM3U')?StreamParser.hls(text,${JSONObject.quote(url)}):StreamParser.dash(text,${JSONObject.quote(url)});})()"
      val p=parser.json(call).getJSONObject("value")
      if(p.has("child"))url=p.getString("child") else {plan=p;break}
     }
     val parts=requireNotNull(plan){"Слишком много вложенных плейлистов"}.getJSONArray("parts")
     require(parts.length() in 1..2000){"Некорректный список частей"};var total=0
     for(i in 0 until parts.length()){
      status("Загрузка части ${i+1} из ${parts.length()}")
      val p=parts.getJSONObject(i);val r=p.optJSONArray("range")?.let{it.getLong(0)..it.getLong(1)}
      require(r==null||(r.first>=0&&r.last>=r.first&&r.last-r.first<VkImportPolicy.AUDIO_LIMIT)){"Некорректный диапазон"}
      val b=bytes(p.getString("url"),VkImportPolicy.AUDIO_LIMIT-total,range=r);total+=b.size
      withContext(Dispatchers.IO){file.appendBytes(b)}
     }
    }
   }
   return inspect(file)
  }catch(e:Throwable){file.delete();throw e}
 }
 suspend fun inspect(file:File):VkAudio=withContext(Dispatchers.IO){
  require(file.length() in 12..VkImportPolicy.AUDIO_LIMIT.toLong()){"Файл пустой или больше 50 МБ"}
  val ext=file.inputStream().use{val header=ByteArray(32);val count=it.read(header);VkImportPolicy.extension(header.copyOf(count.coerceAtLeast(0)))}
  val extractor=MediaExtractor()
  try{
   extractor.setDataSource(file.absolutePath)
   val formats=(0 until extractor.trackCount).map{extractor.getTrackFormat(it)}
   require(formats.none{it.getString(MediaFormat.KEY_MIME)?.startsWith("video/")==true}){"В файле есть видео; выберите аудиодорожку"}
   val track=formats.singleOrNull{it.getString(MediaFormat.KEY_MIME)?.startsWith("audio/")==true}?:error("Аудиодорожка не подтверждена")
   val seconds=if(track.containsKey(MediaFormat.KEY_DURATION))track.getLong(MediaFormat.KEY_DURATION)/1_000_000.0 else 0.0
   require(seconds in 1.0..1200.0){"Длительность должна быть от 1 секунды до 20 минут"}
   VkAudio(file,ext,mapOf("m4a" to "audio/mp4","aac" to "audio/aac","mp3" to "audio/mpeg","ogg" to "audio/ogg","flac" to "audio/flac","wav" to "audio/wav").getValue(ext),seconds)
  }finally{extractor.release()}
 }
}
