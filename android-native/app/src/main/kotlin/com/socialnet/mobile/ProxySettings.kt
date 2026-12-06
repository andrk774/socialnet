package com.socialnet.mobile

import android.content.Context
import java.net.InetSocketAddress
import java.net.Proxy
import org.json.JSONArray
import org.json.JSONObject
import okhttp3.OkHttpClient
import okhttp3.Request
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class SocksServer(val id:String,val name:String,val host:String,val port:Int) {
 fun proxy()=Proxy(Proxy.Type.SOCKS,InetSocketAddress(host,port))
}
class ProxySettings(context:Context) {
 private val prefs=context.getSharedPreferences("connection-proxies",Context.MODE_PRIVATE)
 fun servers():List<SocksServer> = runCatching {
  val a=JSONArray(prefs.getString("servers","[]"));(0 until a.length()).map { val s=a.getJSONObject(it);SocksServer(s.getString("id"),s.getString("name"),s.getString("host"),s.getInt("port")) }
 }.getOrDefault(emptyList())
 fun selectedId()=prefs.getString("selected","").orEmpty()
 fun active()=servers().firstOrNull{it.id==selectedId()}
 fun select(id:String){require(id.isEmpty()||servers().any{it.id==id});prefs.edit().putString("selected",id).commit()}
 fun save(s:SocksServer){
  require(s.host.isNotBlank()&&s.host.none{it.isWhitespace()||it in "/@?#"}&&s.port in 1..65535){"Укажите адрес без протокола и порт 1–65535"}
  val list=servers().filterNot{it.id==s.id}+s
  require(list.size<=20){"Можно сохранить до 20 серверов"}
  val a=JSONArray();list.forEach{a.put(JSONObject().put("id",it.id).put("name",it.name).put("host",it.host).put("port",it.port))}
  prefs.edit().putString("servers",a.toString()).commit()
 }
 fun remove(id:String){val list=servers().filterNot{it.id==id};val a=JSONArray();list.forEach{a.put(JSONObject().put("id",it.id).put("name",it.name).put("host",it.host).put("port",it.port))};prefs.edit().putString("servers",a.toString()).apply();if(selectedId()==id)select("")}
 suspend fun check(s:SocksServer):Long=withContext(Dispatchers.IO){
  val client=OkHttpClient.Builder().proxy(s.proxy()).retryOnConnectionFailure(false).followRedirects(false).connectTimeout(java.time.Duration.ofSeconds(8)).callTimeout(java.time.Duration.ofSeconds(15)).build()
  val start=System.nanoTime()
  try{client.newCall(Request.Builder().url(BuildConfig.SERVER_URL).build()).execute().use{require(it.code in 200..399){"Сервер socialnet ответил HTTP ${it.code}"}};(System.nanoTime()-start)/1_000_000}
  finally{client.connectionPool.evictAll();client.dispatcher.executorService.shutdown()}
 }
}
