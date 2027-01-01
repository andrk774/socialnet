package com.socialnet.mobile

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.AtomicFile
import androidx.work.*
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

// Mango outbox model adapted to socialnet: durable client ID, ACK before removal,
// classified retries, account isolation and server reconciliation.
class MobileSync private constructor(private val context:Context){
 private val cipher=LocalStorageCipher("socialnet_outbox_v1")
 private val mutex=Mutex()
 private val root=File(context.filesDir,"mobile-sync").apply{mkdirs()}
 private val selection = runCatching { read("active") }.getOrElse { JSONObject() }
 private var active = selection.optLong("id")
 var api by mutableStateOf(SocialnetApi(context, selection.optString("profile", "session")))
  private set
 private var saved = selection.optJSONObject("accounts") ?: JSONObject()
 private fun persistSelection(id: Long, profile: String, entries: JSONObject) {
  write("active", JSONObject().put("id", id).put("profile", profile).put("accounts", entries))
 }
 internal suspend fun accounts() = withContext(Dispatchers.IO) { mutex.withLock {
  saved.keys().asSequence().mapNotNull { key ->
   val id = key.toLongOrNull()?.takeIf { it > 0 && it != active } ?: return@mapNotNull null
   SavedAccount(id, saved.getJSONObject(key).getString("label"))
  }.sortedBy { it.label }.toList()
 } }
 internal suspend fun switchAccount(target: Long?) = withContext(Dispatchers.IO) { mutex.withLock {
  val next = if (target == null) "session-" + UUID.randomUUID() else {
   require(target > 0 && target != active)
   saved.getJSONObject(target.toString()).getString("profile")
  }
  val entries = JSONObject(saved.toString())
  if (active > 0 && api.hasSession()) {
   val user = state().getJSONObject("user")
   val label = listOf(user.optString("first_name"), user.optString("last_name"),
    user.optString("username").takeIf { it.isNotBlank() }?.let { "@$it" }.orEmpty())
    .filter { it.isNotBlank() }.joinToString(" ").ifBlank { "#$active" }
   entries.put(active.toString(), JSONObject().put("profile", api.profile).put("label", label))
  }
  entries.remove(target?.toString().orEmpty())
  FirebasePush.disconnect(context)
  BackgroundNotifications.clear(context)
  File(context.cacheDir, "shared").listFiles()?.forEach { it.delete() }
  api.retire { persistSelection(target ?: 0L, next, entries) }
  active = target ?: 0L
  transfers.value = emptyMap()
  saved = entries
  api = SocialnetApi(context, next)
 } }
 private val policy=RetryPolicy()
 private val transfers=MutableStateFlow<Map<String,PendingAttachment>>(emptyMap())
 internal val attachmentTransfers = transfers.asStateFlow()
 private fun transfer(upload:JSONObject,status:String,progress:Int=0,error:String="") {
  val row=PendingAttachment(upload.getString("id"),upload.optString("name"),status,progress,error,upload.optLong("file_size"))
  upload.put("transfer_state",status).put("transfer_error",error)
  transfers.update{it+(row.id to row)}
 }
 private val outboxChanges=kotlinx.coroutines.flow.MutableSharedFlow<Unit>(extraBufferCapacity=1,onBufferOverflow=kotlinx.coroutines.channels.BufferOverflow.DROP_OLDEST)
 internal suspend fun watchOutbox(onChange:suspend ()->Unit){outboxChanges.collect{onChange()}}
 private fun outboxChanged(){outboxChanges.tryEmit(Unit)}
 private fun file(name:String)=AtomicFile(File(root,name))
 private fun read(name:String):JSONObject {
  val f=file(name);if(!f.baseFile.exists())return JSONObject()
  return JSONObject(String(cipher.decrypt(f.readFully(),(BuildConfig.SERVER_URL+name).toByteArray())))
 }
 private fun write(name:String,value:JSONObject){
  val f=file(name);val data=cipher.encrypt(value.toString().toByteArray(),(BuildConfig.SERVER_URL+name).toByteArray())
  val stream=f.startWrite();try{stream.write(data);f.finishWrite(stream)}catch(e:Exception){f.failWrite(stream);throw e}
 }
 private fun key()="account-"+active
 private fun attachmentFile(op:JSONObject):File {
  val id=op.getString("id");require(UUID.fromString(id).toString()==id)
  return File(root,"attachment-$active-$id")
 }
 private fun attachmentBinding(op:JSONObject,index:Int)=(BuildConfig.SERVER_URL+key()+":"+op.getString("id")+":"+index).toByteArray()
 private fun state()=read(key())
 private fun queue(s:JSONObject)=s.optJSONArray("queue")?:JSONArray().also{s.put("queue",it)}
 suspend fun activate(user:JSONObject)=withContext(Dispatchers.IO){mutex.withLock{
  val id = user.getLong("id")
  require(id > 0)
  val s = read("account-$id")
  s.put("user", user)
  write("account-$id", s)
  saved.remove(id.toString())
  persistSelection(id, api.profile, saved)
  active = id
  FirebasePush.schedule(context)
 }}
 internal suspend fun <T> withTrails(session:SocialnetApi,action:(OfflineTrails)->T):T = withContext(Dispatchers.IO) {
  mutex.withLock {
   check(active>0 && session===api && session.hasSession()){"Войдите в аккаунт"}
   action(OfflineTrails(context,active))
  }
 }
 internal suspend fun videoOwner(session: SocialnetApi): Long = mutex.withLock {
  check(active > 0 && session === api && api.hasSession()) { "Войдите в аккаунт, чтобы открыть скачанные видео." }
  active
 }
 suspend fun cached():JSONObject=withContext(Dispatchers.IO){mutex.withLock{if(active>0)state() else JSONObject()}}
 suspend fun cache(name:String,value:JSONObject)=withContext(Dispatchers.IO){mutex.withLock{if(active>0){val s=state();s.put(name,value);write(key(),s)}}}
 // Draft and outbox changes share one encrypted AtomicFile. Moving a draft to the
 // outbox commits both changes together, so a crash cannot send it twice.
 private fun drafts(s:JSONObject)=s.optJSONObject("drafts")?:JSONObject().also{s.put("drafts",it)}
 private fun removeDraftFile(s:JSONObject,draft:JSONObject){
  draftUploads(draft).forEach{upload->
   val q=queue(s)
   val id=upload.getString("id")
   val queued=(0 until q.length()).any{val op=q.getJSONObject(it);op.optString("id")==id||draftUploads(op).any{it.optString("id")==id}}
   val all=drafts(s)
   val retained=all.keys().asSequence().any{key->draftUploads(all.getJSONObject(key)).any{it.optString("id")==id}}
   if(!queued&&!retained)attachmentFile(upload).delete()
  }
 }
 suspend fun saveDraft(owner:Long,conversation:Long,metadata:JSONObject)=withContext(Dispatchers.IO){mutex.withLock{
  if(owner<=0||owner!=active)return@withLock
  val s=state();val all=drafts(s);val old=all.optJSONObject(conversation.toString())?:JSONObject()
  check(all.has(conversation.toString())||all.length()<100){"Сохранено 100 черновиков. Отправьте или удалите ненужные."}
  val value=JSONObject(metadata.toString());setDraftUploads(value,draftUploads(old))
  if(value.optString("body").isBlank()&&draftUploads(value).isEmpty()&&!value.has("sticker")&&!value.has("reply")&&!value.has("editing"))all.remove(conversation.toString())else all.put(conversation.toString(),value)
  write(key(),s)
 }}
 suspend fun attachDraft(owner:Long,conversation:Long,uri:Uri?)=changeDraftFiles(owner,conversation,listOfNotNull(uri),replace=true)
 suspend fun attachDraftFiles(owner:Long,conversation:Long,uris:List<Uri>)=changeDraftFiles(owner,conversation,uris,replace=false)
 private suspend fun changeDraftFiles(owner:Long,conversation:Long,uris:List<Uri>,replace:Boolean)=withContext(Dispatchers.IO){mutex.withLock{
  check(owner>0&&owner==active){"Аккаунт изменился"}
  val s=state();val all=drafts(s);val draft=all.optJSONObject(conversation.toString())?:JSONObject()
  val old=JSONObject(draft.toString())
  val uploads=if(replace)mutableListOf<JSONObject>()else draftUploads(draft).toMutableList()
  require(uploads.size+uris.size<=MAX_CHAT_ATTACHMENTS){"Можно прикрепить до $MAX_CHAT_ATTACHMENTS файлов"}
  val created=mutableListOf<File>()
  try{for(uri in uris){
   check(all.has(conversation.toString())||all.length()<100){"Сохранено 100 черновиков"}
   val resolver=context.contentResolver
   val name=resolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{if(it.moveToFirst())it.getString(0)else null}?:"attachment"
   val kind=attachmentKind(resolver.getType(uri),name)
   val used=root.listFiles()?.filter{it.name.startsWith("attachment-$active-")}?.sumOf{it.length()}?:0L
   check(used+kind.maxBytes<=200L*1024*1024){"Хранилище вложений заполнено. Удалите ненужные черновики."}
   val op=JSONObject().put("id",UUID.randomUUID().toString()).put("name",name).put("mime",kind.mime)
   val target=attachmentFile(op)
   created.add(target)
    val size=resolver.openInputStream(uri)?.use{input->java.io.FileOutputStream(target).use{out->val count=AttachmentChunks.store(input,out,kind.maxBytes){bytes,index->cipher.encrypt(bytes,attachmentBinding(op,index))};out.fd.sync();count}}?:throw java.io.FileNotFoundException()
    op.put("file_size",size);uploads.add(op)
  }
  setDraftUploads(draft,uploads);if(uploads.isNotEmpty())draft.remove("sticker")
  all.put(conversation.toString(),draft);write(key(),s)
  }catch(e:Exception){created.forEach{it.delete()};throw e}
  removeDraftFile(s,old)
 }}
 internal suspend fun moveDraftAttachment(owner:Long,conversation:Long,id:String,offset:Int)=withContext(Dispatchers.IO){mutex.withLock{
  check(owner>0&&owner==active){"Аккаунт изменился"}
  val s=state()
  val draft=checkNotNull(drafts(s).optJSONObject(conversation.toString())){"Черновик не найден"}
  val reordered=moveDraftUpload(draft,id,offset)
  write(key(),s)
  reordered
 }}
 suspend fun removeDraftAttachment(owner:Long,conversation:Long,id:String)=withContext(Dispatchers.IO){mutex.withLock{
  check(owner>0&&owner==active){"Аккаунт изменился"}
  val s=state();val draft=drafts(s).optJSONObject(conversation.toString())?:return@withLock
  val old=JSONObject(draft.toString());setDraftUploads(draft,draftUploads(draft).filter{it.getString("id")!=id})
  write(key(),s);removeDraftFile(s,old)
 }}
 suspend fun discardDraft(owner:Long,conversation:Long)=withContext(Dispatchers.IO){mutex.withLock{
  if(owner<=0||owner!=active)return@withLock
  val s=state();val old=drafts(s).remove(conversation.toString()) as? JSONObject
  write(key(),s);old?.let{removeDraftFile(s,it)}
 }}
 suspend fun enqueueDraft(owner:Long,conversation:Long,text:String,photoId:String?,replyId:Long?=null):Unit=withContext(Dispatchers.IO){mutex.withLock{
  check(owner>0&&owner==active){"Аккаунт изменился"}
  val s=state();val q=queue(s);check(q.length()<100){"Очередь заполнена"}
  val draft=drafts(s).optJSONObject(conversation.toString())?:JSONObject()
  val uploads=draftUploads(draft)
  val op=uploads.singleOrNull()?.let{JSONObject(it.toString())}?:JSONObject().put("id",UUID.randomUUID().toString()).also{if(uploads.isNotEmpty())setDraftUploads(it,uploads)}
  if(uploads.size>1)op.put("name","Файлы: ${uploads.size}")
  op.put("conversation",conversation).put("body",text).put("status","pending").put("attempt",0).put("next",0)
  if(replyId!=null){require(replyId>0);op.put("reply_to_id",replyId)}
  if(photoId!=null){require(uploads.isEmpty());require(UUID.fromString(photoId).toString()==photoId);op.put("attachment",JSONObject().put("kind","photo").put("id",photoId)).put("name","Стикер")}
  require(text.isNotBlank()||uploads.isNotEmpty()||photoId!=null){"Сообщение пустое"}
  q.put(op);drafts(s).remove(conversation.toString());write(key(),s);outboxChanged();schedule(changed=true)
 }}
 suspend fun enqueue(conversation:Long,text:String,uri:Uri?,photoId:String?=null,expectedOwner:Long?=null,replyId:Long?=null):Unit=withContext(Dispatchers.IO){mutex.withLock{
  check(expectedOwner==null||expectedOwner==active){"Аккаунт изменился"}
  check(active>0){"Войдите в аккаунт"};val s=state();val q=queue(s);check(q.length()<100){"Очередь заполнена"}
  val op=JSONObject().put("id",UUID.randomUUID().toString()).put("conversation",conversation).put("body",text).put("status","pending").put("attempt",0).put("next",0)
  if(replyId!=null){require(replyId>0);op.put("reply_to_id",replyId)}
  if(photoId!=null){require(uri==null);require(UUID.fromString(photoId).toString()==photoId);op.put("attachment",JSONObject().put("kind","photo").put("id",photoId)).put("name","Стикер")}
  if(uri!=null){
   val resolver=context.contentResolver
   val name=resolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{if(it.moveToFirst())it.getString(0) else null}?:"attachment"
   val kind=attachmentKind(resolver.getType(uri),name)
   val used=root.listFiles()?.filter{it.name.startsWith("attachment-$active-")}?.sumOf{it.length()}?:0L
   val remaining=200L*1024*1024-used;check(remaining>kind.maxBytes){"Очередь вложений заполнена. Дождитесь отправки файлов."}
   val saved=attachmentFile(op)
   try{
    val size=resolver.openInputStream(uri)?.use{input->saved.outputStream().use{out->AttachmentChunks.store(input,out,kind.maxBytes){bytes,index->cipher.encrypt(bytes,attachmentBinding(op,index))}}}?:throw java.io.FileNotFoundException()
    op.put("file_size",size).put("name",name).put("mime",kind.mime)
   }catch(e:Exception){saved.delete();throw e}
  }
  try{check(s.toString().length+op.toString().length<=40*1024*1024){"Очередь вложений заполнена. Дождитесь отправки."};q.put(op);write(key(),s)}catch(e:Exception){if(op.has("file_size"))attachmentFile(op).delete();throw e};outboxChanged();schedule(changed=true)
 }}
 suspend fun enqueueNotificationReply(owner:Long,conversation:Long,id:String,text:String)=withContext(Dispatchers.IO){mutex.withLock{
  check(owner>0&&owner==active&&api.hasSession()){"Аккаунт изменился"}
  require(conversation>0&&text.isNotBlank()&&text.length<=4000&&UUID.fromString(id).toString()==id)
  val s=state();val seen=s.optJSONArray("notification_replies")?:JSONArray();val q=queue(s)
  if((0 until seen.length()).any{seen.getString(it)==id}||(0 until q.length()).any{q.getJSONObject(it).optString("id")==id})return@withLock
  check(q.length()<100){"Очередь заполнена"}
  q.put(JSONObject().put("id",id).put("conversation",conversation).put("body",text).put("status","pending").put("attempt",0).put("next",0))
  val recent=JSONArray();for(i in maxOf(0,seen.length()-255) until seen.length())recent.put(seen.getString(i));recent.put(id);s.put("notification_replies",recent)
  write(key(),s);outboxChanged();schedule(changed=true)
 }}
 suspend fun retry(id:String)=withContext(Dispatchers.IO){mutex.withLock{val s=state();val q=queue(s);for(i in 0 until q.length()){val op=q.getJSONObject(i);if(op.getString("id")==id){op.put("status","pending").put("next",0).put("attempt",0).remove("error")}};write(key(),s);outboxChanged();schedule(changed=true)}}
 internal suspend fun retryAttachment(id:String,fileId:String)=withContext(Dispatchers.IO){mutex.withLock{
  val s=state();val op=queue(s).let{q->(0 until q.length()).map{q.getJSONObject(it)}.firstOrNull{it.optString("id")==id}}?:return@withLock
  val upload=(if(op.has("uploads"))draftUploads(op)else listOf(op)).firstOrNull{it.optString("id")==fileId}?:return@withLock
  if(upload.has("attachment"))return@withLock
  transfer(upload,"queued");op.put("status","pending").put("next",0).put("attempt",0).remove("error")
  write(key(),s);outboxChanged();schedule(changed=true)
 }}
 suspend fun enqueueForwards(owner:Long,conversation:Long,rows:List<Line>)=withContext(Dispatchers.IO){mutex.withLock{
  check(owner>0 && owner==active && conversation>0)
  val s=state()
  val q=queue(s)
  check(q.length()+rows.distinctBy{it.id}.size<=100){context.getString(R.string.chat_queue_full)}
  // Validate the whole selection before committing a single encrypted queue snapshot.
  for(line in forwardBatch(rows,q.length())){
   q.put(JSONObject().put("id",UUID.randomUUID().toString()).put("conversation",conversation)
    .put("forward_message_id",line.id).put("body",line.body).put("name",context.getString(R.string.chat_forwarded_file))
    .put("status","pending").put("attempt",0).put("next",0))
  }
  write(key(),s)
  outboxChanged()
  schedule(changed=true)
 }}
 suspend fun flush()=withContext(Dispatchers.IO){mutex.withLock{
  if(active<=0||!api.hasSession())return@withLock
  var s=state();var q=queue(s);var i=0;val blocked=mutableSetOf<Long>()
  // Leave deferred work on disk without waking the radio for an account check.
  val now = System.currentTimeMillis()
  val heads = mutableSetOf<Long>()
  if ((0 until q.length()).none { index ->
    val op = q.getJSONObject(index)
    heads.add(op.getLong("conversation")) && op.optString("status") != "failed" && op.optLong("next") <= now
  }) return@withLock
  // Never send cached operations until the server confirms the current account.
  val me=api.request("/users/me",allowOffline=false);check(me.getLong("id")==active){"Аккаунт изменился. Войдите снова, чтобы продолжить отправку."}
  while(i<q.length()){
   val op=q.getJSONObject(i)
   val conversation=op.getLong("conversation")
   if(conversation in blocked||op.optString("status")=="failed"||op.optLong("next")>System.currentTimeMillis()){blocked.add(conversation);i++;continue}
   var currentUpload:JSONObject?=null
   try{
    val uploads=if(op.has("uploads"))draftUploads(op)else listOf(op)
    for(upload in uploads){
     if((upload.has("bytes")||upload.has("file_size"))&&!upload.has("attachment")){
      currentUpload=upload;transfer(upload,"uploading");write(key(),s)
      val kind=attachmentKind(upload.optString("mime"),upload.getString("name"))
      val result=if(upload.has("file_size"))api.uploadAttachment(kind.route,upload.getString("name"),kind.mime,upload.getLong("file_size")){out->
       val reporting=AttachmentProgressStream(out,upload.getLong("file_size")){percent->transfer(upload,"uploading",percent)}
       attachmentFile(upload).inputStream().use{input->AttachmentChunks.restore(input,reporting,upload.getLong("file_size")){bytes,index->cipher.decrypt(bytes,attachmentBinding(upload,index))}}
      }else api.upload(kind.route,upload.getString("name"),kind.mime,android.util.Base64.decode(upload.getString("bytes"),android.util.Base64.NO_WRAP),purpose="message")
      upload.put("attachment",JSONObject().put("kind",kind.kind).put("id",result.getString("id")));upload.remove("bytes");transfer(upload,"uploaded",100);write(key(),s);currentUpload=null
     }
    }
    val request=JSONObject().put("body",op.getString("body")).put("client_id",op.getString("id"))
    if(op.has("reply_to_id"))request.put("reply_to_id",op.getLong("reply_to_id"))
    if(op.has("forward_message_id")){request.remove("body");request.put("forward_message_id",op.getLong("forward_message_id"))}
    val attachments=uploads.mapNotNull{it.optJSONObject("attachment")}
    if(attachments.isNotEmpty())request.put("attachments",JSONArray(attachments))
    api.request("/conversations/"+op.getLong("conversation")+"/messages",request)
    // Commit a copy: a failed disk write must not remove the original operation
    // from the in-memory queue subsequently persisted by the error handler.
    val acknowledged=JSONObject(s.toString());queue(acknowledged).remove(i)
    write(key(),acknowledged);s=acknowledged;q=queue(s)
    outboxChanged()
    transfers.update{current->current-uploads.map{it.optString("id")}.toSet()}
    uploads.filter{it.has("file_size")}.forEach{attachmentFile(it).delete()}
   }catch(e:Exception){
    if(e is kotlinx.coroutines.CancellationException)throw e
    currentUpload?.let{transfer(it,"failed",error=mobileOperationError(e))}
    if(e is ApiFailure && e.status==401){
     // An expired login is not a failed message; keep its key and retry budget.
     op.put("status","pending").put("next",0).put("error",mobileOperationError(e));write(key(),s);throw e
    }
    val error=when(e){is ApiFailure->when(e.status){401->AppError.Unauthorized;403->AppError.Forbidden;404->AppError.NotFound();409->AppError.Conflict();408->AppError.Timeout();429->AppError.RateLimited(e.retrySeconds);in 500..599->AppError.Server(e.status);else->AppError.Validation(emptyMap())};is java.io.IOException->AppError.Network(e);else->AppError.Storage(e)}
    val attempt=op.optInt("attempt")+1;op.put("attempt",attempt).put("error",mobileOperationError(e))
    op.put("status",if(policy.shouldRetry(error,attempt))"pending" else "failed")
    op.put("next",policy.retryAt(System.currentTimeMillis(),error,attempt))
    blocked.add(conversation);write(key(),s);if(error is AppError.Network||error is AppError.Unauthorized)throw e;i++
   }
  }
 }}
 suspend fun hasPending(): Boolean = withContext(Dispatchers.IO) { mutex.withLock {
  if (active <= 0 || !api.hasSession()) return@withLock false
  val q = queue(state())
  val heads = mutableSetOf<Long>()
  // A permanent failure blocks later messages in that chat until manual retry.
  (0 until q.length()).any { index ->
   val op = q.getJSONObject(index)
   heads.add(op.getLong("conversation")) && op.optString("status") == "pending"
  }
 }}
 suspend fun logout()=withContext(Dispatchers.IO){mutex.withLock{try{FirebasePush.disconnect(context);api.logout()}finally{
  transfers.value=emptyMap()
  BackgroundNotifications.clear(context)
  if(active>0){OfflineTrails(context,active).clear();file(key()).delete();root.listFiles()?.filter{it.name.startsWith("attachment-$active-")}?.forEach{it.delete()}};active=0;persistSelection(0, api.profile, saved);File(context.cacheDir,"shared").listFiles()?.forEach{it.delete()}
 }}}
 fun schedule(changed: Boolean = false){
  val constraints=Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
  val manager=WorkManager.getInstance(context)
  // Closing the race with a worker finishing just after a new commit requires
  // one follow-up. A normal launch still preserves an existing backoff.
  val mode = if (changed) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.KEEP
  manager.enqueueUniqueWork("socialnet-outbox",mode,OneTimeWorkRequestBuilder<MobileSyncWorker>()
   .setConstraints(constraints).setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS).build())
  if (!changed) manager.cancelUniqueWork("socialnet-sync") // obsolete 15-minute polling job
 }
 companion object{ @Volatile private var instance:MobileSync?=null
 fun get(context:Context):MobileSync=instance?:synchronized(this){instance?:MobileSync(context.applicationContext).also{instance=it}}
 }
}
class MobileSyncWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params){
 override suspend fun doWork():Result=try{val sync=MobileSync.get(applicationContext);sync.flush();if(sync.hasPending())Result.retry() else Result.success()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:ApiFailure){if(e.status==401)Result.failure() else Result.retry()}catch(e:Exception){Result.retry()}
}
