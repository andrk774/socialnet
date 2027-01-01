package com.socialnet.mobile

import android.content.Context
import android.util.AtomicFile
import java.io.File
import org.json.JSONObject

// Snapshots are opt-in and never part of Android backups. Serialize with
// MobileSync's account lock so a download cannot recreate data after logout.
internal class OfflineTrails(context:Context,val owner:Long) {
    private val dir=File(context.noBackupFilesDir, "atlas-"+owner)
    private val cipher=LocalStorageCipher()
    init {require(owner>0)}

    private fun file(id:String)=AtomicFile(File(dir,requireNotNull(videoKey(id))))
    private fun binding(id:String)=(BuildConfig.SERVER_URL+"|atlas|"+owner+"|"+id).toByteArray()
    fun delete(id:String) = file(id).delete()
    fun clear() { dir.deleteRecursively() }
    fun read(id:String):JSONObject {
        val f=file(id)
        val bytes=f.openRead().use {
            require(it.channel.size() in 1L..10_000_000L)
            it.readBytes()
        }
        return JSONObject(String(cipher.decrypt(bytes,binding(id)),Charsets.UTF_8)).also { require(it.getString("id")==id) }
    }
    fun list():List<JSONObject> = dir.listFiles().orEmpty().filter{videoKey(it.name)!=null}
        .sortedByDescending{it.lastModified()}.map { f ->
            val info=JSONObject().put("id",f.name)
            runCatching {
                val route=read(f.name)
                info.put("title",route.getString("title")).put("distance_m",route.optInt("distance_m"))
                    .put("gain_m",route.optInt("gain_m")).put("loss_m",route.optInt("loss_m")).put("saved_at",route.optString("saved_at"))
            }.getOrElse{info.put("title","Повреждённая копия").put("broken",true)}
        }
    fun save(route:JSONObject,layer:AtlasLayer) {
        val id=route.getString("id")
        val target=file(id)
        check(dir.exists() || dir.mkdirs())
        val snapshot=JSONObject()
        for(k in listOf("id","title","distance_m","gain_m","loss_m","duration_sec","moving_sec","waypoints",
            "profile","detail","preview","hidden_ends_m","notices","public_note")) snapshot.put(k,route.opt(k))
        snapshot.put("saved_at",java.time.Instant.now().toString()).put("atlas",layer.snapshot())
        val data=cipher.encrypt(snapshot.toString().toByteArray(),binding(id))
        check(data.size<=9_999_900 && dir.listFiles().orEmpty().sumOf{it.length()}+data.size<=128*1024*1024)
        val stream=target.startWrite()
        try {stream.write(data);target.finishWrite(stream)}
        catch(t:Throwable){target.failWrite(stream);throw t}
    }
}
