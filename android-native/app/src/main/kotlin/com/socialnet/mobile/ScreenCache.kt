package com.socialnet.mobile

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.security.MessageDigest

/** Persistent, encrypted snapshots. Never shared between login sessions. */
class ScreenCache(context: Context, profile: String = "session") {
 private val prefs=context.getSharedPreferences(profile,Context.MODE_PRIVATE)
 private val root=File(context.filesDir,if(profile=="session") "screen-cache" else "screen-cache-$profile")
 private val cipher=LocalStorageCipher()
 private fun scope():String? {
  if(!prefs.contains("refresh"))return null
  return prefs.getString("screen_scope",null) ?: java.util.UUID.randomUUID().toString().also{prefs.edit().putString("screen_scope",it).commit()}
 }
 private fun key(path:String)=MessageDigest.getInstance("SHA-256").digest(path.toByteArray()).joinToString(""){"%02x".format(it)}
 @Synchronized fun read(path:String):ByteArray?=runCatching {
  val scope=scope()?:return null
  val file=File(root,"$scope/${key(path)}")
  val bytes=cipher.decrypt(AtomicFile(file).readFully(),(BuildConfig.SERVER_URL+scope+path).toByteArray())
  file.setLastModified(System.currentTimeMillis());bytes
 }.getOrNull()
 @Synchronized fun write(path:String,bytes:ByteArray){runCatching {
  val scope=scope()?:return
  val dir=File(root,scope).apply{mkdirs()};val file=AtomicFile(File(dir,key(path)))
  val data=cipher.encrypt(bytes,(BuildConfig.SERVER_URL+scope+path).toByteArray())
  val stream=file.startWrite();try{stream.write(data);file.finishWrite(stream)}catch(e:Exception){file.failWrite(stream);throw e}
  val files=dir.listFiles().orEmpty().sortedBy{it.lastModified()};var total=files.sumOf{it.length()}
  for(old in files){if(total<=150L*1024*1024)break;val size=old.length();if(old.delete())total-=size}
 }}
 @Synchronized fun remove(path:String){val scope=scope()?:return;AtomicFile(File(root,"$scope/${key(path)}")).delete()}
 @Synchronized internal fun inspect(cutoff: Long? = null): CacheStats {
  val id = prefs.getString("screen_scope", null) ?: return CacheStats()
  if (runCatching { java.util.UUID.fromString(id).toString() }.getOrNull() != id) return CacheStats()
  val digest = Regex("[0-9a-f]{64}")
  return inspectCache(File(root, id), cutoff, digest::matches)
 }
 @Synchronized fun clear(){root.deleteRecursively();prefs.edit().remove("screen_scope").commit()}
}
