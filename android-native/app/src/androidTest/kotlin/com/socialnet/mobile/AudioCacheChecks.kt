package com.socialnet.mobile

import android.content.Context
import java.io.File
import java.util.UUID
import org.json.JSONObject

internal suspend fun verifyAudioCache(context:Context):String {
 val root=File(context.cacheDir,"audio-cache-check-${UUID.randomUUID()}").apply{mkdirs()}
 try{
 val cache=AudioCache(File(root,"account-one"));val other=AudioCache(File(root,"account-two"))
 val manual=File(root,"manual-download.audio").apply{writeBytes(ByteArray(10))}
 val first=JSONObject().put("id",UUID.randomUUID()).put("title","First")
 val second=JSONObject().put("id",UUID.randomUUID()).put("title","Second")
 cache.save(first,2000){it.writeBytes(ByteArray(800))}
 check(AudioCache(File(root,"account-one")).audio(first)?.length()==800L){"Cache did not survive re-opening"}
 check(other.audio(first)==null){"Cache crossed account boundary"}
 cache.audio(first)!!.setLastModified(1000)
 cache.save(second,2000){it.writeBytes(ByteArray(800))}
 cache.trim(1200)
 check(cache.audio(first)==null&&cache.audio(second)!=null){"Oldest track not evicted"}
 check(cache.bytes()<=1200){"Limit exceeded"}
 val broken=JSONObject().put("id",UUID.randomUUID())
 try{cache.save(broken,2000){it.writeBytes(ByteArray(20));throw java.io.IOException("Interrupted fixture")};error("Expected failure")}catch(_:java.io.IOException){}
 check(cache.audio(broken)==null&&File(root,"account-one").listFiles()!!.none{it.extension=="part"}){"Partial cache committed"}
 cache.clear();check(cache.tracks().isEmpty()&&cache.bytes()==0L)
 check(manual.length()==10L){"Manual download removed"}
 return "PASS: persistent cache; account isolation; size limit and oldest eviction; incomplete download cleanup; clear preserves manual downloads."
 }finally{root.deleteRecursively()}
}
