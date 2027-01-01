package com.socialnet.mobile

import android.content.Context
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import org.json.JSONObject

class ApiFailure(val status: Int, message: String, val retryAfter: Boolean = false, val retrySeconds: Long? = null) : Exception(message)

// Retry once only on a transient read failure. Credential refresh, body writes,
// upload and payment calls never pass through this helper.
internal fun <T> readScreen(path:String,fetch:()->T):T {
 if(!path.startsWith("/") || path.startsWith("/auth/"))return fetch()
 try { return fetch() } catch(e:Exception) {
  val temporary=when(e){
   is ApiFailure -> !e.retryAfter && e.status in listOf(502,503,504)
   is java.net.UnknownHostException,is java.net.SocketException,
   is java.net.SocketTimeoutException,is java.io.EOFException -> true
   else -> false
  }
  if(!temporary||Thread.currentThread().isInterrupted)throw e
 }
 return fetch()
}
class SocialnetApi(context: Context, internal val profile: String = "session") {
 internal val app: Context = context.applicationContext
 internal suspend fun videoTransferRequest(owner:Long,path:String,body:JSONObject?,method:String?)=
  withContext(Dispatchers.IO){lock.withLock{
   require(path.startsWith("/resumable-videos"))
   verifyMusicOwner(owner.toString())
   raw(path,body,method=method)
  }}
 @Volatile private var retired = false
 private fun requireActive() = check(!retired) { "Аккаунт изменился" }
 internal suspend fun retire(persistSelection: () -> Unit) = lock.withLock {
  // The native encrypted session belongs to this profile. Never import the next WebView's cookies.
  if (prefs.getBoolean("web_shared", false)) sharedCookie()?.let { if (it != cookie) saveCookie(it) }
  check(prefs.edit().remove("web_shared").commit())
  withContext(Dispatchers.Main) {
   val web = android.webkit.CookieManager.getInstance()
   kotlinx.coroutines.suspendCancellableCoroutine<Unit> { done ->
    web.removeAllCookies { done.resumeWith(Result.success(Unit)) }
   }
   web.flush()
   android.webkit.WebStorage.getInstance().deleteAllData()
  }
  persistSelection()
  retired = true
  token = ""
  cookie = ""
  routedClient?.dispatcher?.cancelAll()
 }

 internal val screenCache=ScreenCache(context,profile)
 private val offlineRead=OfflineRead(screenCache::read,screenCache::write,screenCache::remove)
 private fun cachedRead(key:String,fetch:()->ByteArray)=offlineRead.get(key,fetch)
 private val prefs = context.getSharedPreferences(profile, Context.MODE_PRIVATE)
 private val cipher = LocalStorageCipher()
 private val binding = BuildConfig.SERVER_URL.toByteArray()
 private val lock = Mutex()
 private var token = ""
 private var cookie = ""
 private val sessionCookieName = SessionCookies.name(BuildConfig.SERVER_URL)
 private fun sharedCookie() = SessionCookies.read(BuildConfig.SERVER_URL, android.webkit.CookieManager.getInstance().getCookie(BuildConfig.SERVER_URL+"api/v1/auth/refresh"))
 private val proxySettings=ProxySettings(context)
 private var clientKey:String?=null
 private var routedClient:OkHttpClient?=null
 internal fun connectionKey()=proxySettings.selectedId()
 @Synchronized internal fun networkClient():OkHttpClient {
  requireActive()
  val key=connectionKey()
  if(routedClient==null||clientKey!=key){
   routedClient?.connectionPool?.evictAll()
   val proxy=if(key.isEmpty())java.net.Proxy.NO_PROXY else requireNotNull(proxySettings.active()){"Выбранный прокси не найден"}.proxy()
   routedClient=baseClient.newBuilder().proxy(proxy).build();clientKey=key
  }
  return routedClient!!
 }
 private val client get()=networkClient()
 private val baseClient = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
  .pingInterval(java.time.Duration.ofSeconds(25))
  .retryOnConnectionFailure(false).connectTimeout(java.time.Duration.ofSeconds(3)).callTimeout(java.time.Duration.ofSeconds(25)).build()
 init {
  cookie = runCatching { prefs.getString("refresh",null)?.let {
   String(cipher.decrypt(Base64.decode(it,Base64.NO_WRAP),binding))
  } ?: "" }.getOrElse { prefs.edit().clear().commit(); "" }
  if(prefs.getBoolean("web_shared",false))sharedCookie()?.let { if(it!=cookie)saveCookie(it) }
 }
 fun mediaPath(value:String):String {
  val base=java.net.URI(BuildConfig.SERVER_URL)
  val target=base.resolve(value)
  require(target.scheme==base.scheme && target.host==base.host && target.port==base.port && target.userInfo==null)
  return target.rawPath + (target.rawQuery?.let{"?"+it}?:"")
 }
 suspend fun mediaHeaders(url:String,forceRefresh:Boolean=false):Map<String,String> = withContext(Dispatchers.IO){lock.withLock{
  requireActive()
  mediaPath(url)
  if(token.isEmpty()||forceRefresh)refresh()
  mapOf("Authorization" to "Bearer $token")
 }}
 fun hasSession() = cookie.isNotEmpty()
 private fun saveCookie(value:String) {
  if(value.isEmpty()) { prefs.edit().clear().commit(); cookie=""; return }
  val encoded=Base64.encodeToString(cipher.encrypt(value.toByteArray(),binding),Base64.NO_WRAP)
  check(prefs.edit().putString("refresh",encoded).commit()) { "Не удалось сохранить сеанс" }
  cookie=value
 }
 suspend fun prepareWebSession()=withContext(Dispatchers.IO){lock.withLock{refresh()}}
 private fun raw(path:String, body:JSONObject?=null, upload:RequestBody?=null, method:String?=null):JSONObject {
  requireActive()
  val url=BuildConfig.SERVER_URL+"api/v1"+path
  val builder=Request.Builder().url(url)
  if(token.isNotEmpty()) builder.header("Authorization","Bearer "+token)
  if(path.startsWith("/auth/") && prefs.getBoolean("web_shared",false)) {
   sharedCookie()?.let { if(it!=cookie)saveCookie(it) }
  }
  if(path.startsWith("/auth/") && cookie.isNotEmpty()) builder.header("Cookie",sessionCookieName+"="+cookie)
  if(upload!=null) builder.post(upload)
  else if(body!=null) builder.post(body.toString().toRequestBody("application/json".toMediaType()))
  if(method!=null)builder.method(method,body?.toString()?.toRequestBody("application/json".toMediaType()))
  (if(upload!=null)client.newBuilder().connectTimeout(java.time.Duration.ofSeconds(15)).writeTimeout(java.time.Duration.ofSeconds(90)).readTimeout(java.time.Duration.ofMinutes(5)).callTimeout(java.time.Duration.ofMinutes(15)).build()else if(path=="/ai/generate"&&body?.optString("kind")=="image")client.newBuilder().readTimeout(java.time.Duration.ofMinutes(3)).callTimeout(java.time.Duration.ofMinutes(4)).build()else client).newCall(builder.build()).execute().use { response ->
   val text=response.readSessionBody { headers ->
    headers.forEach { header ->
     // Keep the encrypted native copy before interacting with WebView storage.
     Cookie.parse(response.request.url,header)?.takeIf{it.name==sessionCookieName}?.let {
      saveCookie(if(it.expiresAt<=System.currentTimeMillis()) "" else it.value)
      prefs.edit().putBoolean("web_shared",true).commit()
     }
     android.webkit.CookieManager.getInstance().apply { setAcceptCookie(true); setCookie(url,header); flush() }
    }
   }
   val json=if(text.isBlank()) JSONObject() else runCatching{JSONObject(text)}.getOrElse{JSONObject()}
   if(!response.isSuccessful) {
    val problem=json.optJSONObject("error")
    val fields=problem?.optJSONObject("fields")?.keys()?.asSequence()?.toSet().orEmpty()
    val message=authError(path,response.code,problem?.optString("code").orEmpty(),fields)
     ?: uploadError(path,response.code)
     ?: when(response.code){
    401->unauthorizedMessage(path)
    403->"Нет доступа к этому действию"
    429->"Слишком много запросов. Попробуйте позже"
    413->"Файл превышает допустимый размер."
    415->"Формат файла не поддерживается."
    422->"Сервер не принял данные. Проверьте заполненные поля."
    428->"Примите актуальные условия в настройках аккаунта."
    else->"Не удалось выполнить запрос (код "+response.code+")"
    }
    val hint = response.header("Retry-After")
    throw ApiFailure(response.code, message, hint != null, hint?.trim()?.toLongOrNull())
   }
   return json
  }
 }
 suspend fun login(email:String,password:String)=withContext(Dispatchers.IO){lock.withLock {
  screenCache.clear();offlineRead.reset()
  val r=raw("/auth/login",JSONObject().put("email",email.trim()).put("password",password))
  if(!r.optBoolean("mfa_required")) token=r.getString("access_token")
  r.optString("mfa_token")
 }}
 suspend fun mangoAvailable():Boolean=withContext(Dispatchers.IO){
  if(!BuildConfig.SERVER_URL.startsWith("https://"))return@withContext false
  val request=Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/')+"/api/v1/auth/providers").header("Cache-Control","no-cache").build()
  client.newBuilder().followRedirects(false).followSslRedirects(false).callTimeout(java.time.Duration.ofSeconds(6)).build().newCall(request).execute().use { response ->
   if(!response.isSuccessful)return@withContext false
   val stream=response.body?.byteStream()?:return@withContext false
   val buffer=ByteArray(4096);val output=java.io.ByteArrayOutputStream()
   while(true){val size=stream.read(buffer);if(size<0)break;if(output.size()+size>65536)return@withContext false;output.write(buffer,0,size)}
   val bytes=output.toByteArray()
   val providers=JSONObject(String(bytes,Charsets.UTF_8)).optJSONArray("providers")?:return@withContext false
   (0 until providers.length()).any { providers.optJSONObject(it)?.optString("id")=="mango" }
  }
 }
 suspend fun mangoLogin(code:String,verifier:String)=withContext(Dispatchers.IO){lock.withLock {
  check(!hasSession()) { "Сначала завершите текущий сеанс" }
  val result=raw("/auth/mobile/exchange",JSONObject().put("code",code).put("verifier",verifier))
  token=result.getString("access_token");screenCache.clear();offlineRead.reset()
 }}
 suspend fun verify(challenge:String,code:String)=withContext(Dispatchers.IO){lock.withLock {
  token=raw("/auth/2fa/verify",JSONObject().put("mfa_token",challenge)
   .put(if(code.contains("-")||code.length>8)"backup_code" else "code",code)).getString("access_token")
 }}
 suspend fun register(fields:JSONObject)=withContext(Dispatchers.IO){lock.withLock{
  screenCache.clear();offlineRead.reset()
  token=raw("/auth/register",fields).getString("access_token")
 }}
 suspend fun forgotPassword(email:String)=withContext(Dispatchers.IO){lock.withLock{
  raw("/auth/password/forgot",JSONObject().put("email",email.trim()))
 }}
 private fun refresh(){try{token=raw("/auth/refresh",JSONObject()).getString("access_token")}catch(e:ApiFailure){if(e.status==401){token="";saveCookie("")};throw e}}
 suspend fun request(path:String,body:JSONObject?=null,allowOffline:Boolean=true):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  requireActive()
  fun load():JSONObject = if(body==null&&allowOffline)readScreen(path){raw(path)} else raw(path,body)
  fun fetch():JSONObject{if(token.isEmpty())refresh();return try{load()}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();load()}}
  if(body==null&&allowOffline)JSONObject(String(cachedRead("api:$path"){fetch().toString().toByteArray()},Charsets.UTF_8))
  else if(body==null)offlineRead.refresh(::fetch) else fetch()
 }}
 internal suspend fun updateLyrics(path: String, text: String): JSONObject {
  val reply = update(path, JSONObject().put("text", text))
  withContext(Dispatchers.IO) { lock.withLock {
   if (!retired && hasSession()) screenCache.write("api:$path", reply.toString().toByteArray())
  } }
  return reply
 }
 suspend fun update(path:String,body:JSONObject,method:String="PUT"):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  if(token.isEmpty())refresh()
  try{raw(path,body,method=method)}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw(path,body,method=method)}
 }}
 internal suspend fun ownComments(owner:Long,after:Long):JSONObject {
  require(after>=0L)
  return underAccount(owner,"/users/me/comments?after=$after",null,"GET") {}
 }
 internal suspend fun ownerWrite(owner:Long,path:String,body:JSONObject,method:String="POST"):JSONObject {
  require(method in setOf("PUT","POST","PATCH","DELETE") && path.startsWith("/") && !path.startsWith("//"))
  return underAccount(owner,path,body,method) {}
 }
 // Keep the account check and debit together. Never replay a POST under a refreshed session.
 internal suspend fun walletWrite(owner: Long, path: String, body: JSONObject, method: String = "POST",
                                  allowed: () -> Boolean): JSONObject {
  require(walletEndpoint(path,method))
  return underAccount(owner,path,body,method) { me ->
   if (!allowed()) throw ApiFailure(401, "Аккаунт изменился")
   if (walletNeedsVerification(path) && !me.optBoolean("email_verified")) throw ApiFailure(403, "Подтвердите почту")
  }
 }
 private suspend fun underAccount(owner:Long,path:String,body:JSONObject?,method:String,check:(JSONObject)->Unit):JSONObject = withContext(Dispatchers.IO) {
  lock.withLock {
   require(owner > 0)
   if (token.isEmpty()) refresh()
   val me = try { raw("/users/me") } catch (e: ApiFailure) {
    if (e.status != 401) throw e
    refresh()
    raw("/users/me")
   }
   if (me.getLong("id") != owner) throw ApiFailure(401, "Аккаунт изменился")
   check(me)
   coroutineContext.ensureActive()
   raw(path, body, method = method)
  }
 }
 internal suspend fun markReadFromNotification(owner:Long,conversation:Long,message:Long):Boolean=withContext(Dispatchers.IO){lock.withLock{
  require(owner>0&&conversation>0&&message>0)
  if(token.isEmpty())refresh()
  val current=try{raw("/users/me")}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw("/users/me")}
  if(current.getLong("id")!=owner)return@withLock false
  // Revalidate the account on the next attempt instead of replaying a write after session refresh.
  raw("/conversations/$conversation/read",JSONObject().put("up_to",message))
  true
 }}
 internal suspend fun reportHealth(owner: String, version: Int, crash: Boolean, allowed: () -> Boolean) =
  withContext(Dispatchers.IO) { lock.withLock {
   if (!hasSession() || !allowed()) return@withLock false
   if (token.isEmpty()) refresh()
   if (raw("/users/me").getString("id") != owner || !allowed()) return@withLock false
   raw("/users/me/android-health", JSONObject()
    .put("channel", UpdatePolicy.channel(BuildConfig.DEBUG))
    .put("versionCode", version).put("status", if (crash) "crash" else "ok").put("consent", true))
   true
  } }
 // Keep identity validation, duplicate lookup and submission under the same session lock.
 // Never use offline cache for this delivery acknowledgement.
 suspend fun deliverDiagnostic(owner:String,id:String,subject:String,body:String,enabled:()->Boolean):Boolean=withContext(Dispatchers.IO){lock.withLock{
  require(java.util.UUID.fromString(id).toString()==id)
  fun verifyOwner():Boolean {
   if(token.isEmpty())refresh()
   val current=try{raw("/users/me")}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw("/users/me")}
   return current.getLong("id").toString()==owner
  }
  if(!verifyOwner())return@withLock false
  val items=raw("/tickets?q=$id").getJSONArray("items")
  if(!enabled())return@withLock false
  if((0 until items.length()).none{items.getJSONObject(it).optString("subject")==subject}) {
   // A 401 or lost response is retried by the worker from the identity check and lookup.
   raw("/tickets",JSONObject().put("subject",subject).put("message",body))
  }
  true
 }}
 suspend fun upload(path:String,name:String,mime:String,bytes:ByteArray,purpose:String="photo"):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  if(token.isEmpty())refresh()
  val body=attachmentForm(path,name,bytes.toRequestBody(mime.toMediaType()),purpose)
  try{raw(path,upload=body)}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw(path,upload=body)}
 }}
 internal suspend fun extractAssistantFile(owner:Long, bytes:ByteArray):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  requireActive()
  require(owner>0 && bytes.size in 1..12*1024*1024)
  if(token.isEmpty())refresh()
  val current=try{raw("/users/me")}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw("/users/me")}
  check(current.getLong("id")==owner)
  val body=MultipartBody.Builder().setType(MultipartBody.FORM)
   .addFormDataPart("file","source",bytes.toRequestBody("application/octet-stream".toMediaType())).build()
  raw("/ai/extract",upload=body)
 }}
 internal suspend fun uploadAttachment(path:String,name:String,mime:String,size:Long,write:(java.io.OutputStream)->Unit):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  require(path in setOf("/media","/documents","/video-messages","/voice"))
  val job=kotlinx.coroutines.currentCoroutineContext()[kotlinx.coroutines.Job]!!
  val payload=object:RequestBody(){override fun contentType()=mime.toMediaType();override fun contentLength()=size;override fun writeTo(sink:okio.BufferedSink){
   val out=object:java.io.FilterOutputStream(sink.outputStream()) {override fun write(b:ByteArray,off:Int,len:Int){if(!job.isActive)throw java.io.InterruptedIOException("Загрузка отменена");out.write(b,off,len)}};write(out)
  }}
  val body=attachmentForm(path,name,payload,purpose="message")
  if(token.isEmpty())refresh()
  try{raw(path,upload=body)}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw(path,upload=body)}
 }}
 internal suspend fun uploadTrail(bytes:ByteArray, hiddenEnds:Int):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  requireActive()
  require(hiddenEnds in listOf(0,200,500,1000))
  validateTrail(bytes)
  if(token.isEmpty())refresh()
  val body=MultipartBody.Builder().setType(MultipartBody.FORM)
   .addFormDataPart("hidden_ends_m",hiddenEnds.toString())
   .addFormDataPart("file","track.gpx",bytes.toRequestBody("application/gpx+xml".toMediaType())).build()
  try{raw("/routes",upload=body)}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw("/routes",upload=body)}
 }}
 suspend fun download(path:String):ByteArray=withContext(Dispatchers.IO){lock.withLock{
  require(path.startsWith("/")&&!path.startsWith("//")&&!path.contains(".."))
  fun fetch():ByteArray {
   if(token.isEmpty())refresh()
   val request=Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/')+path).header("Authorization","Bearer "+token).build()
   client.newCall(request).execute().use{response->
    if(!response.isSuccessful)throw ApiFailure(response.code,"Не удалось загрузить вложение")
    val stream=response.body?.byteStream()?:error("Empty response")
    val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192)
    while(true){val n=stream.read(buffer);if(n<0)break;check(out.size()+n<=10*1024*1024){"Вложение больше 10 МБ"};out.write(buffer,0,n)}
    out.toByteArray()
   }.let{return it}
  }
  cachedRead("media:$path"){try{fetch()}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();fetch()}}
 }}
 suspend fun downloadAudio(url:String,destination:java.io.File,resume:Boolean=false,progress:suspend(Int)->Unit)=withContext(Dispatchers.IO){
  val path=mediaPath(url)
  val headers=mediaHeaders(url)
  val validator=destination.musicValidator()
  val previous=if(resume&&validator.isFile&&validator.length() in 1..512)validator.readText() else ""
  val offset=if(previous.isNotBlank()&&destination.isFile)destination.length() else 0L
  val request=Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/')+path).apply{
   headers.forEach{(k,v)->header(k,v)}
   header("Accept-Encoding","identity")
   if(offset>0)header("Range","bytes=$offset-").header("If-Range",previous)
  }.build()
  val call=client.newBuilder().callTimeout(java.time.Duration.ofMinutes(5)).build().newCall(request)
  val job=kotlinx.coroutines.currentCoroutineContext()[kotlinx.coroutines.Job]!!
  val cancellation=launch(start=kotlinx.coroutines.CoroutineStart.UNDISPATCHED){try{kotlinx.coroutines.awaitCancellation()}finally{call.cancel()}}
  try{call.execute().use{response->
   if(response.code==416&&offset>0){validator.delete();throw java.io.IOException("Диапазон устарел")}
   if(!response.isSuccessful)throw ApiFailure(response.code,"Не удалось скачать трек (${response.code})")
   val body=response.body
   val append=response.code==206
   val length=if(append)verifiedAudioLength(offset,body.contentLength(),response.header("Content-Range")) else body.contentLength()
   check(length<=MAX_MUSIC_BYTES){"Трек больше 50 МБ"}
   var total=if(append)offset else 0L
   var last=-1
   body.byteStream().use{input->java.io.FileOutputStream(destination,append).use{out->
    if(resume&&!append){
     val marker=response.header("ETag")?.takeIf{it.startsWith('"')&&it.endsWith('"')}?:response.header("Last-Modified")
     validator.writeText(marker.orEmpty())
    }
    val buffer=ByteArray(65536)
    while(true){
     if(!job.isActive)throw kotlinx.coroutines.CancellationException()
     val n=input.read(buffer)
     if(n<0)break
     total+=n
     check(total<=MAX_MUSIC_BYTES){"Трек больше 50 МБ"}
     out.write(buffer,0,n)
     val percent=if(length>0)(total*100/length).toInt()else 0
     if(percent!=last){progress(percent);last=percent}
    }
    out.fd.sync()
   }}
   check(total>0&&(length<0||total==length)){"Загрузка прервана"}
  }}finally{cancellation.cancel()}
 }
 suspend fun uploadFile(path:String,file:java.io.File,mime:String,title:String,autoCaptions:Boolean=false,progress:(Int)->Unit):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  require(path=="/media"||path=="/videos")
  val job=kotlinx.coroutines.currentCoroutineContext()[kotlinx.coroutines.Job]!!
  val payload=object:RequestBody(){override fun contentType()=mime.toMediaType();override fun contentLength()=file.length();override fun writeTo(sink:okio.BufferedSink){file.inputStream().use{input->val buffer=ByteArray(65536);var sent=0L;while(true){if(!job.isActive)throw java.io.InterruptedIOException("Загрузка отменена");val n=input.read(buffer);if(n<0)break;sink.write(buffer,0,n);sent+=n;progress((sent*100/file.length().coerceAtLeast(1)).toInt())}}}}
  val body=MultipartBody.Builder().setType(MultipartBody.FORM).addFormDataPart("title",title).apply{if(path=="/videos")addFormDataPart("auto_captions",autoCaptions.toString()) else addFormDataPart("purpose","photo")}.addFormDataPart("file",file.name,payload).build()
  if(token.isEmpty())refresh()
  try{raw(path,upload=body)}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw(path,upload=body)}
 }}
 internal suspend fun libraryImport(owner:String,action:String,body:JSONObject):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  require(action in setOf("preview","apply","favorites/remove"))
  if(token.isEmpty())refresh()
  val user=try{raw("/users/me")}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw("/users/me")}
  check(user.getString("id")==owner)
  val result=raw("/music/imports/"+action,body)
  if(action!="favorites/remove"&&!result.has("items"))throw java.io.IOException("Incomplete response")
  result
 }}
 // Called under the session lock for each import write, including a cover-only retry.
 private fun verifyMusicOwner(accountId:String){
  requireActive()
  if(token.isEmpty())refresh()
  val current=try{raw("/users/me")}catch(e:ApiFailure){if(e.status!=401)throw e;refresh();raw("/users/me")}
  require(accountId.isNotBlank()&&current.optString("id")==accountId){"Аккаунт изменился. Откройте перенос заново."}
 }
 internal suspend fun uploadMusicCover(id:String,name:String,mime:String,bytes:ByteArray,accountId:String):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  verifyMusicOwner(accountId)
  val path="/tracks/$id/cover"
  raw(path,upload=attachmentForm(path,name,bytes.toRequestBody(mime.toMediaType()),"photo"))
 }}
 internal suspend fun importMusic(file:java.io.File,mime:String,title:String,artist:String,accountId:String):JSONObject=withContext(Dispatchers.IO){lock.withLock{
  verifyMusicOwner(accountId)
  val body=MultipartBody.Builder().setType(MultipartBody.FORM)
   .addFormDataPart("import_key","file:auto").addFormDataPart("title",title.take(200)).addFormDataPart("artist",artist.take(200))
   .addFormDataPart("file",VkImportPolicy.filename(artist,title,mapOf("audio/mp4" to "m4a","audio/aac" to "aac","audio/mpeg" to "mp3","audio/ogg" to "ogg","audio/flac" to "flac","audio/wav" to "wav").getValue(mime)),file.asRequestBody(mime.toMediaType())).build()
  raw("/tracks",upload=body)
 }}
 suspend fun logout()=withContext(Dispatchers.IO){lock.withLock{
  try{raw("/auth/logout",JSONObject())}finally{screenCache.clear();token="";saveCookie("")}
 }}
}
