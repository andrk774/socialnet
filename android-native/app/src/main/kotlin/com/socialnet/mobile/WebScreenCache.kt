package com.socialnet.mobile

import android.webkit.*
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import android.util.Base64

/** Same-origin GET fallback, including the styles and scripts that render a section. */
class WebScreenCache(private val cache:ScreenCache, private val networkClient:()->OkHttpClient) {
 @Volatile private var offlineUntil=0L
 fun load(request:WebResourceRequest):WebResourceResponse? {
  val url=request.url.toString();val base=android.net.Uri.parse(BuildConfig.SERVER_URL)
  if(request.method!="GET"||request.url.scheme!=base.scheme||request.url.host!=base.host||request.url.port!=base.port)return null
  val path=request.url.path.orEmpty()
  val key="web:$url"
  if(!WebCachePolicy.eligiblePath(path)){cache.remove(key);return null}
  fun saved():WebResourceResponse?=cache.read(key)?.let { bytes->runCatching {
   val data=JSONObject(String(bytes,Charsets.UTF_8))
   check(data.optInt("version")==WebCachePolicy.VERSION)
   val values=data.getJSONObject("headers")
   val headers=values.keys().asSequence().associateWith{values.getString(it)}
   val mime=data.getString("mime")
   check(WebCachePolicy.mayStore(path,200,mime,headers))
   WebResourceResponse(mime,"UTF-8",200,"OK",decodedHeaders(headers),Base64.decode(data.getString("body"),Base64.NO_WRAP).inputStream())
  }.getOrElse{cache.remove(key);null} }
  if(System.currentTimeMillis()<offlineUntil)return saved()?:empty(request)
  return try{
   val query=Request.Builder().url(url)
   // Let OkHttp negotiate and decode gzip. WebView headers may advertise Brotli,
   // but intercepted responses must contain decoded bytes.
   request.requestHeaders.filterKeys{it.lowercase(java.util.Locale.ROOT) !in setOf("accept-encoding","range","if-none-match","if-modified-since")}.forEach{(k,v)->query.header(k,v)}
   CookieManager.getInstance().getCookie(url)?.let{query.header("Cookie",it)}
   networkClient().newCall(query.build()).execute().use { response->
    if(response.code in 500..599){offlineUntil=System.currentTimeMillis()+5000;return saved()?:empty(request)}
    if(response.code in listOf(401,403,404))cache.remove(key)
    if(!response.isSuccessful)return null
    val body=response.body
    if(body.contentLength()>10L*1024*1024)return null
    val output=java.io.ByteArrayOutputStream()
    body.byteStream().use{input->val buffer=ByteArray(8192);while(output.size()<=10*1024*1024){val count=input.read(buffer);if(count<0)break;output.write(buffer,0,count)}}
    val bytes=output.toByteArray()
    if(bytes.size>10*1024*1024)return null
    val mime=body.contentType()?.let{"${it.type}/${it.subtype}"}?:"application/octet-stream"
    response.headers("Set-Cookie").forEach{CookieManager.getInstance().setCookie(url,it)}
    val headers=response.headers.toMap()
    if(WebCachePolicy.mayStore(path,response.code,mime,headers))
     cache.write(key,JSONObject().put("version",WebCachePolicy.VERSION).put("headers",JSONObject(WebCachePolicy.retainedHeaders(headers))).put("mime",mime).put("body",Base64.encodeToString(bytes,Base64.NO_WRAP)).toString().toByteArray())
    else cache.remove(key)
    WebResourceResponse(mime,body.contentType()?.charset(Charsets.UTF_8)?.name(),response.code,response.message.ifBlank{"OK"},decodedHeaders(response.headers.toMap()),bytes.inputStream())
   }
  }catch(_:java.io.IOException){offlineUntil=System.currentTimeMillis()+5000;saved()?:empty(request)}
 }
 private fun decodedHeaders(headers:Map<String,String>)=headers.filterKeys{it.lowercase(java.util.Locale.ROOT) !in setOf("content-type","content-length","content-encoding","transfer-encoding","connection")}
 private fun empty(request:WebResourceRequest):WebResourceResponse? {
  if(!request.isForMainFrame)return WebResourceResponse("text/plain","UTF-8",503,"Offline",emptyMap(),byteArrayOf().inputStream())
  return WebResourceResponse("text/html","UTF-8",503,"Offline",mapOf("Content-Type" to "text/html; charset=utf-8","Cache-Control" to "no-store"),WebOfflinePage.html.toByteArray(Charsets.UTF_8).inputStream())
 }
}
