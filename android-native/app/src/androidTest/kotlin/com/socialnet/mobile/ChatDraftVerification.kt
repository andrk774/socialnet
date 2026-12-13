package com.socialnet.mobile

import android.content.Context
import android.content.ContextWrapper
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import org.json.JSONObject

/** Real Android Keystore and disk, isolated from the signed-in user's files.
 * No API request or message is sent. The normal worker never reads this test root. */
internal suspend fun verifyChatDrafts(base:Context):String {
 val name="qa-chat-drafts-"+UUID.randomUUID();val root=File(base.cacheDir,name).apply{mkdirs()}
 val preferences=mutableSetOf<String>()
 val context=object:ContextWrapper(base){
  override fun getFilesDir()=File(root,"files").apply{mkdirs()}
  override fun getCacheDir()=File(root,"cache").apply{mkdirs()}
  override fun getSharedPreferences(key:String,mode:Int)=base.getSharedPreferences("$name-$key",mode).also{preferences.add("$name-$key")}
 }
 val source=File(File(base.cacheDir,"shared").apply{mkdirs()},"$name.txt")
 val constructor=MobileSync::class.java.getDeclaredConstructor(Context::class.java).apply{isAccessible=true}
 fun reopen()=constructor.newInstance(context)
 val active=MobileSync::class.java.getDeclaredField("active").apply{isAccessible=true}
 val write=MobileSync::class.java.getDeclaredMethod("write",String::class.java,JSONObject::class.java).apply{isAccessible=true}
 try{
  val sync=reopen();active.setLong(sync,42);write.invoke(sync,"active",JSONObject().put("id",42))
  sync.saveDraft(42,101,JSONObject().put("body","First draft"))
  sync.saveDraft(42,102,JSONObject().put("body","Second draft"))
  val bytes=("DRAFT-PRIVATE-CONTENT\n".repeat(30000)).toByteArray();source.writeBytes(bytes)
  sync.attachDraft(42,101,FileProvider.getUriForFile(base,base.packageName+".files",source))
  check(source.delete())
  val restored=reopen();val state=restored.cached();val drafts=state.getJSONObject("drafts")
  check(drafts.getJSONObject("101").getString("body")=="First draft")
  check(drafts.getJSONObject("102").getString("body")=="Second draft")
  val upload=drafts.getJSONObject("101").getJSONObject("upload");val id=upload.getString("id")
  val stored=File(context.filesDir,"mobile-sync/attachment-42-$id")
  check(!stored.readBytes().toString(Charsets.ISO_8859_1).contains("DRAFT-PRIVATE-CONTENT"))
  val out=ByteArrayOutputStream();val cipher=LocalStorageCipher("socialnet_outbox_v1")
  stored.inputStream().use{input->AttachmentChunks.restore(input,out,upload.getLong("file_size")){chunk,index->cipher.decrypt(chunk,(BuildConfig.SERVER_URL+"account-42:$id:$index").toByteArray())}}
  check(out.toByteArray().contentEquals(bytes))
  sync.saveDraft(43,101,JSONObject().put("body","Wrong account"))
  check(reopen().cached().getJSONObject("drafts").getJSONObject("101").getString("body")=="First draft")
  active.setLong(restored,43);check(!restored.cached().has("drafts"));active.setLong(restored,42)
  restored.saveDraft(42,101,JSONObject().put("body","Final text"))
  restored.enqueueDraft(42,101,"Final text",null,replyId=55)
  val committed=reopen().cached()
  check(!committed.getJSONObject("drafts").has("101"))
  check(committed.getJSONObject("drafts").getJSONObject("102").getString("body")=="Second draft")
  val pending=committed.getJSONArray("queue");check(pending.length()==1)
  check(pending.getJSONObject(0).getString("id")==id&&pending.getJSONObject(0).getString("body")=="Final text")
  check(pending.getJSONObject(0).getLong("reply_to_id")==55L)
  val batch=listOf(Line(23,"later",""),Line(22,"first",""))
  check(runCatching{restored.enqueueForwards(43,102,batch)}.isFailure)
  check(runCatching{restored.enqueueForwards(42,102,batch+Line(24,"","",encrypted=true))}.isFailure)
  check(reopen().cached().getJSONArray("queue").length()==1)
  restored.enqueueForwards(42,102,batch)
  val queued=reopen().cached().getJSONArray("queue")
  check(queued.length()==3)
  check(queued.getJSONObject(1).getLong("forward_message_id")==22L)
  check(queued.getJSONObject(2).getLong("forward_message_id")==23L)
  check(queued.getJSONObject(1).getString("id")!=queued.getJSONObject(2).getString("id"))
  check(stored.isFile)
  restored.discardDraft(42,102);check(!reopen().cached().getJSONObject("drafts").has("102"))
  return "PASS: per-chat drafts survive store recreation; encrypted attachment survives source deletion; account isolation; atomic draft-to-outbox transfer preserves upload; independent deletion. No messages sent."
 }finally{source.delete();check(root.canonicalPath.startsWith(base.cacheDir.canonicalPath+File.separator));root.deleteRecursively();preferences.forEach{base.deleteSharedPreferences(it)}}
}
