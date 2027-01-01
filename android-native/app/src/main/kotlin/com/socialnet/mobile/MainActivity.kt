package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import android.app.Application
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.net.Uri
import kotlinx.coroutines.delay
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import org.json.JSONArray
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.SmartDisplay
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.WifiTethering
import androidx.compose.ui.platform.LocalContext
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import org.json.JSONObject
import com.socialnet.mobile.theme.MangoTheme

data class Chat(val id:Long,val title:String,val preview:String,val unread:Int,val avatar:String="",val username:String="",val kind:String="direct",val at:String="",val peerId:Long=0,val firstUnreadId:Long=0,val latestId:Long=0)
data class Line(val id:Long,val body:String,val at:String,val files:List<Pair<String,String>> = emptyList(),val mine:Boolean=false,val photos:List<String> = emptyList(),val media:List<JSONObject> = emptyList(), val encrypted:Boolean=false, val deleted:Boolean=false,val quote:ChatQuote?=null,val service:Boolean=false, val attachmentKinds: List<String> = emptyList())
data class Pending(val id:String,val text:String,val status:String,val error:String="",val attachments:List<PendingAttachment> = emptyList())
class MobileModel(app:Application):AndroidViewModel(app){
 private val sync=MobileSync.get(app)
 internal val attachmentTransfers get() = sync.attachmentTransfers
 val api get()=sync.api
 internal var savedAccounts by mutableStateOf(listOf<SavedAccount>())
  private set
 var stickers=NativeStickerState(viewModelScope,api);private set
 private var composerSticker by mutableStateOf<NativeSticker?>(null)
 var sticker:NativeSticker?
  get()=composerSticker
  set(value){composerSticker=value;saveComposer()}
 var realtime=RealtimeClient(api);private set
 internal var calls=CallController(app,api,viewModelScope);private set
 internal var newConversation by mutableStateOf<NewConversation?>(null)
 private fun resetCommunication(){calls.reset();newConversation=null;pending=emptyList();restoreComposer();clearSelection()}
 override fun onCleared(){resetCommunication();super.onCleared()}
 suspend fun watchOutbox(){sync.watchOutbox{while(busy||syncing)delay(100);if(ready)syncOnce()}}
 suspend fun watchRealtime(visible:()->Boolean){realtime.run(onCall=calls::changed){
  if(visible()){while(busy||syncing)delay(100);if(visible())syncOnce()}
 }}
 internal var attachments by mutableStateOf<List<DraftAttachment>>(emptyList());private set
 var savingDraft by mutableStateOf(false);private set
 var draftError by mutableStateOf("");private set
 private var draftOwner=0L
 private var restoringDraft=false
 private var draftJob:kotlinx.coroutines.Job?=null
 var pending by mutableStateOf(listOf<Pending>()); private set
 var syncing by mutableStateOf(false); private set
 var syncProblem by mutableStateOf(""); private set
 var ready by mutableStateOf(false); private set
 var busy by mutableStateOf(false); private set
 var error by mutableStateOf(""); private set
 var authNotice by mutableStateOf(""); private set
 var mangoAvailable by mutableStateOf(false); private set
 private var mangoCheck=0
 suspend fun checkMangoIntegration(){
  val check=++mangoCheck;mangoAvailable=false
  val available=try{api.mangoAvailable()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){false}
  if(check==mangoCheck)mangoAvailable=available
 }
 var challenge by mutableStateOf(""); private set
 var name by mutableStateOf(""); private set
 var chats by mutableStateOf(listOf<Chat>()); private set
 var selected by mutableStateOf<Chat?>(null); private set
 var lines by mutableStateOf(listOf<Line>()); private set
 internal var selectedIds by mutableStateOf(emptySet<Long>());private set
 internal var reactionRevision by mutableIntStateOf(0);private set
 internal fun clearSelection(){selectedIds=emptySet()}
 internal fun toggleSelection(line:Line){
  if(!line.deleted && !busy)selectedIds=if(line.id in selectedIds)selectedIds-line.id else selectedIds+line.id
 }
 internal fun markVisibleRead(chat:Long,upTo:Long){
  if(selected?.id!=chat || viewingHistory || upTo<=0)return
  viewModelScope.launch{
   try{
    val ack=api.request("/conversations/$chat/read",JSONObject().put("up_to",upTo),allowOffline=false).getLong("last_read_id")
    chats=chats.map{if(it.id==chat && it.latestId<=ack)it.copy(unread=0,firstUnreadId=0) else it}
   }catch(e:kotlinx.coroutines.CancellationException){throw e}
   catch(_:Exception){ /* The next server refresh retains the authoritative unread count. */ }
  }
 }
 var chatPanel by mutableStateOf("")
 private var composerText by mutableStateOf("")
 var draft:String
  get()=composerText
  set(value){composerText=value;saveComposer()}
 private var composerReply by mutableStateOf<Line?>(null)
 var reply:Line?
  get()=composerReply
  set(value){composerReply=value;saveComposer()}
 private var composerEdit by mutableStateOf<Line?>(null)
 var editing:Line?
  get()=composerEdit
  set(value){composerEdit=value;saveComposer()}
 private fun lineDraft(line:Line)=JSONObject().put("id",line.id).put("body",line.body).put("at",line.at)
 private fun restoreLine(data:JSONObject?)=data?.let{Line(it.getLong("id"),it.optString("body"),it.optString("at"))}
 private fun composerData()=JSONObject().put("body",draft).also{data->
  sticker?.let{data.put("sticker",JSONObject().put("id",it.id).put("title",it.title).put("url",it.url))}
  reply?.let{data.put("reply",lineDraft(it))};editing?.let{data.put("editing",lineDraft(it))}
 }
 private fun saveComposer(){
  if(restoringDraft)return
  val id=selected?.id?:return;val owner=draftOwner;if(owner<=0)return
  val data=composerData();val previous=draftJob;savingDraft=true
  draftJob=viewModelScope.launch{
   previous?.join()
   try{sync.saveDraft(owner,id,data);draftError=""}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){draftError="Черновик не сохранён: "+mobileOperationError(e)}
   finally{if(draftJob==kotlinx.coroutines.currentCoroutineContext()[kotlinx.coroutines.Job])savingDraft=false}
  }
 }
 private fun restoreComposer(data:JSONObject=JSONObject()){
  restoringDraft=true
  try{draft=data.optString("body");reply=restoreLine(data.optJSONObject("reply"));editing=restoreLine(data.optJSONObject("editing"));sticker=data.optJSONObject("sticker")?.let{NativeSticker.from(it)}
   attachments=draftUploads(data).map{DraftAttachment(it.getString("id"),it.optString("name"),it.optLong("file_size"))}
  }finally{restoringDraft=false}
 }
 fun attachFiles(owner:Long,id:Long,uris:List<Uri>)=run{
  if(owner<=0||id<=0||draftOwner!=owner)return@run
  draftJob?.join();sync.attachDraftFiles(owner,id,uris)
  val data=sync.cached().optJSONObject("drafts")?.optJSONObject(id.toString())?:JSONObject();if(selected?.id==id&&draftOwner==owner)restoreComposer(data)
 }
 fun removeAttachment(fileId:String)=run{
  val id=selected?.id?:return@run;val owner=draftOwner;draftJob?.join();sync.removeDraftAttachment(owner,id,fileId)
  val data=sync.cached().optJSONObject("drafts")?.optJSONObject(id.toString())?:JSONObject();if(selected?.id==id&&draftOwner==owner)restoreComposer(data)
 }
 fun moveAttachment(fileId: String, offset: Int) = run {
  val id = selected?.id ?: return@run
  val owner = draftOwner
  draftJob?.join()
  val files = sync.moveDraftAttachment(owner, id, fileId, offset)
  if (selected?.id == id && draftOwner == owner) attachments = files
 }
 fun chooseSticker(value:NativeSticker)=run{val id=selected?.id?:return@run;draftJob?.join();sync.attachDraft(draftOwner,id,null);attachments=emptyList();sticker=value;draftJob?.join()}
 fun beginEdit(line:Line)=run{val id=selected?.id?:return@run;draftJob?.join();sync.attachDraft(draftOwner,id,null);attachments=emptyList();editing=line;reply=null;draft=line.body;sticker=null;draftJob?.join()}
 var messageCursor by mutableStateOf<String?>(null); private set
 var chatCursor by mutableStateOf<String?>(null); private set
 private var historyExtended=false
 private var chatHistoryExtended=false
 var viewingHistory by mutableStateOf(false);private set
 var focusedMessage by mutableStateOf<Long?>(null);private set
 fun jumpToMessage(message:JSONObject)=run{
  val id=message.getLong("conversation_id");val anchor=message.getLong("id")
  val previous=selected?.id
  val page=api.request("/conversations/$id/messages?around=$anchor",allowOffline=false)
  val fresh=chatPageLines(page,draftOwner,id)
  draftJob?.join()
  val state=sync.cached()
  if(!ready||selected?.id!=previous)return@run
  clearSelection()
  if(previous!=id){
   selected=chats.find{it.id==id}?:Chat(id,message.optString("conversation_title").ifBlank{"Беседа"},"",0,kind=message.optString("conversation_kind"),peerId=message.optLong("peer_id"))
   restoreComposer(state.optJSONObject("drafts")?.optJSONObject(id.toString())?:JSONObject())
   draftError=""
  }
  pending=pendingForChat(state,draftOwner,id)
  chatPanel="";viewingHistory=true;historyExtended=true;messageCursor=page.pageCursor()
  lines=mergeChatLines(emptyList(),fresh);focusedMessage=anchor
 }
 fun latestMessages()=run{
  val id=selected?.id?:return@run
  // Keep the search result visible if loading, parsing or caching the latest window fails.
  val page=refreshChatWindow(api,id,null)
  val fresh=chatPageLines(page,draftOwner,id)
  sync.cache("messages-"+id,page)
  if(selected?.id!=id || !ready)return@run
  viewingHistory=false;focusedMessage=null;historyExtended=false;messageCursor=page.pageCursor()
  applyMessages(fresh,latest=true,complete=true)
 }
 fun olderMessages()=run{val id=selected?.id?:return@run;val cursor=messageCursor?:return@run
  val page=api.request("/conversations/$id/messages?limit=50&before=$cursor")
  if(selected?.id==id){
   val fresh=chatPageLines(page,draftOwner,id)
   historyExtended=true;messageCursor=page.pageCursor();applyMessages(fresh)
  }
 }
 fun olderChats()=run{val cursor=chatCursor?:return@run;val page=api.request("/conversations?limit=50&before=$cursor");val old=chats;applyChats(page);chats=(old+chats).associateBy{it.id}.values.toList();chatHistoryExtended=true;chatCursor=page.pageCursor()}
 fun pinMessage(line:Line)=run{
  val id=selected?.id?:return@run
  api.update("/conversations/$id/pin",JSONObject().put("message_id",line.id),"PUT")
  clearSelection()
  loadMessages()
 }
 internal fun deleteSelection()=run{
  val id=selected?.id?:return@run
  val batch=pickedLines(lines,selectedIds)
  check(batch.canDeleteTogether())
  // Retire each acknowledged ID. On failure only pending IDs remain selected.
  for(line in batch){
   if(selected?.id!=id) return@run
   api.update("/conversations/$id/messages/${line.id}",JSONObject(),"DELETE")
   if(selected?.id!=id) return@run
   selectedIds=selectedIds-line.id
   lines=lines.filter{it.id!=line.id}.map{
    if(it.quote?.id==line.id)it.copy(quote=ChatQuote(line.id,deleted=true))else it
   }
   if(reply?.id==line.id)reply=null
  }
  loadMessages()
 }
 internal fun forwardSelection(target:Long)=run{
  val batch=pickedLines(lines,selectedIds)
  check(batch.size==selectedIds.size)
  sync.enqueueForwards(draftOwner,target,batch)
  clearSelection()
  loadPending()
  android.widget.Toast.makeText(getApplication<Application>(),getApplication<Application>().getString(R.string.chat_queued,batch.size),android.widget.Toast.LENGTH_SHORT).show()
 }

 init { run {savedAccounts=sync.accounts();val cached=sync.cached();if(api.hasSession()&&cached.has("user")){
  val user=cached.getJSONObject("user");draftOwner=user.getLong("id");name=user.optString("first_name");ready=true;applyChats(cached.optJSONObject("chats")?:JSONObject());sync.schedule()
 }else if(api.hasSession()){identify();loadChats()} } }
 private fun run(block:suspend ()->Unit){if(busy)return;busy=true;error="";viewModelScope.launch{
  try{block()}catch(e:Exception){if(e is kotlinx.coroutines.CancellationException)throw e;error=mobileOperationError(e)
   if(e is ApiFailure && e.status==401){resetCommunication();ready=false;chats=emptyList();lines=emptyList();selected=null}
  }finally{busy=false}
 }}
 private suspend fun identify(){val u=api.request("/users/me",allowOffline=false);if(draftOwner!=u.getLong("id")){chats=emptyList();chatCursor=null;chatHistoryExtended=false};name=u.optString("first_name")+" "+u.optString("last_name");sync.activate(u);savedAccounts=sync.accounts();draftOwner=u.getLong("id");ready=true;sync.schedule()}
 private fun applyChats(data:JSONObject){val a=data.optJSONArray("items")?:JSONArray();chats=(0 until a.length()).map{i->
 val c=a.getJSONObject(i);val peer=c.optJSONObject("peer");Chat(c.getLong("id"),c.optString("title").ifBlank{peer?.let{it.optString("first_name")+" "+it.optString("last_name")}?:"Беседа"},chatPreview(c.optJSONObject("last_message")),c.optInt("unread"),peer?.optString("avatar_url").orEmpty(),peer?.optString("username").orEmpty(),c.optString("kind"),c.optJSONObject("last_message")?.optString("created_at").orEmpty(),peer?.optLong("id")?:0,c.optLong("first_unread_id"),c.optJSONObject("last_message")?.optLong("id")?:0)}}
 private suspend fun loadChats(){val data=api.request("/conversations?limit=50",allowOffline=false);sync.cache("chats",data);val old=chats;applyChats(data);if(!chatHistoryExtended)chatCursor=data.pageCursor();if(data.pageCursor()!=null)chats=(chats+old.filter{it.id !in chats.map{c->c.id}}).distinctBy{it.id}}
 suspend fun syncOnce(){if(!ready||busy||syncing)return;syncing=true
 try{sync.flush();loadChats();if(selected!=null){loadMessages();reactionRevision++};error="";syncProblem=""}catch(e:Exception){
  if(e is kotlinx.coroutines.CancellationException)throw e
  syncProblem=if(e is java.io.InterruptedIOException)getApplication<Application>().getString(R.string.chat_sync_timeout) else mobileOperationError(e)
  if(e is ApiFailure&&e.status==401&&!api.hasSession()){
   resetCommunication();ready=false;chats=emptyList();lines=emptyList();selected=null
  }
 }finally{try{loadPending()}finally{syncing=false}}}
 private suspend fun loadPending(){
  val state=sync.cached()
  pending=pendingForChat(state,draftOwner,selected?.id)
 }
 fun retry(id:String)=run{sync.retry(id);loadPending()}
 internal fun retryAttachment(id:String,fileId:String)=run{sync.retryAttachment(id,fileId);loadPending()}
 fun cancelMfa(){if(!busy){challenge="";error=""}}
 fun login(email:String,password:String)=run{challenge=api.login(email,password);if(challenge.isEmpty()){identify();loadChats()}}
 fun mangoLogin(code:String,verifier:String)=run{api.mangoLogin(code,verifier);challenge="";identify();loadChats()}
 fun browserError(message:String){error=message}
 fun register(fields:JSONObject)=run{api.register(fields);identify();loadChats()}
 fun forgotPassword(email:String)=run{api.forgotPassword(email);authNotice="Если аккаунт с такой почтой существует, письмо со ссылкой для восстановления отправлено."}
 fun clearAuthMessage(){error="";authNotice=""}
 fun verify(code:String)=run{api.verify(challenge,code);challenge="";identify();loadChats()}
 fun refresh(){viewModelScope.launch{syncOnce()}}
 internal fun createConversation(form:NewConversation)=run{
  if(form!==newConversation||!ready||draftOwner!=form.owner||!form.valid(chats))return@run
  form.error=""
  val chat=try{form.submit(api,chats)}
  catch(e:kotlinx.coroutines.CancellationException){throw e}
  catch(e:Exception){
   if(e is ApiFailure&&e.status==401)throw e
   form.error=if(e is ApiFailure&&e.status==403)"Проверьте настройки приватности выбранных участников" else mobileOperationError(e)
   return@run
  }
  if(!ready||draftOwner!=form.owner)return@run
  newConversation=null
  chats=listOf(chat)+chats.filterNot{it.id==chat.id}
  openConversation(chat)
 }
 fun open(chat:Chat)=run{openConversation(chat)}
 private suspend fun openConversation(chat:Chat){
  draftJob?.join()
  clearSelection()
  selected=chat;chatPanel="";viewingHistory=false;focusedMessage=null;historyExtended=false;messageCursor=null
  lines=emptyList();pending=emptyList();restoreComposer();draftError=""
  val state=sync.cached()
  if(selected?.id!=chat.id||!ready)return
  restoreComposer(state.optJSONObject("drafts")?.optJSONObject(chat.id.toString())?:JSONObject())
  pending=pendingForChat(state,draftOwner,chat.id)
  state.optJSONObject("messages-"+chat.id)?.let{cached->
   val fresh=runCatching{chatPageLines(cached,draftOwner,chat.id)}.getOrNull()
   if(fresh!=null){messageCursor=cached.pageCursor();applyMessages(fresh)}
  }
  loadMessages()
 }
 fun back(){
  clearSelection();selected=null;restoreComposer();lines=emptyList();pending=emptyList()
  messageCursor=null;focusedMessage=null;viewingHistory=false;chatPanel=""
 }
 private fun applyMessages(fresh:List<Line>,latest:Boolean=false,complete:Boolean=false){
  lines=if(latest)reconcileChatLines(lines,fresh,complete)else mergeChatLines(lines,fresh)
  selectedIds=selectedIds.intersect(lines.filterNot{it.deleted}.map{it.id}.toSet())
  if(reply!=null && fresh.any{it.id==reply?.id && it.deleted})reply=null
 }
 private suspend fun loadMessages(){
  if(viewingHistory)return
  val id=selected?.id?:return
  val data=refreshChatWindow(api,id,lines.maxOfOrNull{it.id})
  val fresh=chatPageLines(data,draftOwner,id)
  sync.cache("messages-"+id,data)
  if(selected?.id!=id || viewingHistory || !ready)return
  if(!historyExtended)messageCursor=data.pageCursor()
  applyMessages(fresh,latest=true,complete=data.pageCursor()==null)
 }
 internal val recordingOwner:Long get()=draftOwner
 suspend fun sendRecordedNote(owner:Long,conversation:Long,uri:Uri){
  check(ready&&owner>0&&owner==draftOwner&&selected?.id==conversation){"Беседа или аккаунт изменились"}
  // Once submission begins, complete the atomic local queue write even if the UI closes.
  val replyId=reply?.id
  kotlinx.coroutines.withContext(kotlinx.coroutines.NonCancellable){
   sync.enqueue(conversation,"",uri,expectedOwner=owner,replyId=replyId)
   if(replyId!=null && selected?.id==conversation && draftOwner==owner && reply?.id==replyId)reply=null
  }
  try{loadPending()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){/* The durable queue already accepted the note. */}
 }
 fun send()=run{val id=selected?.id?:return@run;draftJob?.join();check(draftError.isBlank()){draftError};val text=draft.trim();if(text.isBlank()&&attachments.isEmpty()&&sticker==null)return@run
  val edit=editing
  if(edit!=null){api.update("/conversations/$id/messages/${edit.id}",JSONObject().put("body",text),"PUT");sync.discardDraft(draftOwner,id);restoreComposer();loadMessages()}
  else{
   sync.enqueueDraft(draftOwner,id,text,sticker?.id,reply?.id)
   restoreComposer()
   loadPending()
  }
 }
 fun openFile(path:String,title:String)=run{
  val bytes=api.download(path);val file=java.io.File(getApplication<Application>().cacheDir,"shared").apply{mkdirs()}.resolve(java.util.UUID.randomUUID().toString()+"-"+title.replace(Regex("[^a-zA-Z0-9а-яА-Я._-]"),"_").take(100))
  file.writeBytes(bytes);val app=getApplication<Application>();val uri=androidx.core.content.FileProvider.getUriForFile(app,app.packageName+".files",file)
  val intent=android.content.Intent(android.content.Intent.ACTION_VIEW).setDataAndType(uri,android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase())?:"application/octet-stream").addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION or android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
  app.startActivity(intent)
 }
 internal var switchingAccount by mutableStateOf(false)
  private set
 internal fun changeAccount(target: Long?) = run {
  if (syncing || (target == null && !ready)) return@run
  draftJob?.join()
  val app = getApplication<Application>()
  resetCommunication()
  AutoDiagnostics.enable(app, false)
  AutoDiagnostics.owner(app, "")
  MusicSession.get(app).logout(preserveResume = true)
  val previousReady = ready
  switchingAccount = true
  ready = false
  try { sync.switchAccount(target) }
  catch (e: Exception) { ready = previousReady; throw e }
  finally { switchingAccount = false }
  draftOwner = 0
  chatCursor = null
  chatHistoryExtended = false
  syncProblem = ""
  stickers.clear()
  stickers = NativeStickerState(viewModelScope, api)
  realtime = RealtimeClient(api)
  calls = CallController(app, api, viewModelScope)
  restoreComposer()
  clearSelection()
  name = ""
  chats = emptyList()
  lines = emptyList()
  pending = emptyList()
  selected = null
  challenge = ""
  authNotice = ""
  draftError = ""
  savedAccounts = sync.accounts()
  if (target != null) {
   val cached = sync.cached()
   val user = cached.optJSONObject("user")
   check(api.hasSession() && user?.optLong("id") == target) { "Сеанс завершён. Войдите в аккаунт снова." }
   name = user.optString("first_name") + " " + user.optString("last_name")
   draftOwner = target
   applyChats(cached.optJSONObject("chats") ?: JSONObject())
   ready = true
   sync.schedule()
  }
 }
 fun logout()=run{AutoDiagnostics.enable(getApplication(),false);AutoDiagnostics.owner(getApplication(),"");resetCommunication();draftJob?.join();draftOwner=0;chatCursor=null;chatHistoryExtended=false;syncProblem="";stickers.clear();restoreComposer();MusicSession.get(getApplication()).logout();try{sync.logout()}finally{android.webkit.CookieManager.getInstance().removeAllCookies(null);android.webkit.CookieManager.getInstance().flush();android.webkit.WebStorage.getInstance().deleteAllData();ready=false;name="";chats=emptyList();lines=emptyList();pending=emptyList();selected=null;challenge=""}}

}
class MainActivity:ProtectedActivity(){
 companion object { const val OPEN_NOTIFICATIONS="com.socialnet.mobile.OPEN_NOTIFICATIONS"; const val OPEN_MUSIC="com.socialnet.mobile.OPEN_MUSIC"; const val OPEN_CONVERSATION="com.socialnet.mobile.OPEN_CONVERSATION" }
 private var openNotifications by mutableStateOf(false)
 private var openMusic by mutableStateOf(false)
 private var destinationRequest by mutableStateOf<String?>(null)
 private fun readDestinationIntent(intent: android.content.Intent) {
  when (intent.action) {
   android.content.Intent.ACTION_VIEW -> pendingLink=socialLink(BuildConfig.SERVER_URL,intent.dataString)
   OPEN_DESTINATION -> destinationRequest = intent.getStringExtra("destination")?.takeIf { it in mainDestinations }
   MusicDownloadNotifications.OPEN_DOWNLOADS -> destinationRequest = MusicDownloadNotifications.OPEN_DOWNLOADS
  }
 }
 private var pendingLink by mutableStateOf<String?>(null)
 private var sharedTrack by mutableStateOf<String?>(null)
 private var conversationRequest by mutableStateOf<Pair<Long,Long>?>(null)
 private fun readConversationIntent(intent:android.content.Intent){if(intent.action==OPEN_CONVERSATION){val owner=intent.getLongExtra("owner",0);val chat=intent.getLongExtra("conversation",0);conversationRequest=if(owner>0&&chat>0)owner to chat else null}}
 override fun onCreate(savedInstanceState:Bundle?){
  super.onCreate(savedInstanceState)
  if(savedInstanceState==null)UpdateAlerts.schedule(applicationContext)
  pendingLink=savedInstanceState?.getString("pendingLink")
  destinationRequest=savedInstanceState?.getString("destinationRequest")
  if(savedInstanceState==null)readDestinationIntent(intent)
  if(savedInstanceState==null)readConversationIntent(intent)else{val owner=savedInstanceState.getLong("notificationOwner");val chat=savedInstanceState.getLong("notificationChat");if(owner>0&&chat>0)conversationRequest=owner to chat}
  openNotifications=savedInstanceState?.getBoolean("openNotifications") ?: (intent.action==OPEN_NOTIFICATIONS)
  openMusic=savedInstanceState?.getBoolean("openMusic") ?: (intent.action==OPEN_MUSIC)
  sharedTrack=if(savedInstanceState!=null)savedInstanceState.getString("sharedTrack")else MusicLinks.request(intent.dataString,BuildConfig.SERVER_URL)
  enableEdgeToEdge();setContent{MangoTheme{Box(Modifier.fillMaxSize()){ProtectedContent{Surface(Modifier.fillMaxSize()){MobileApp(pendingLink=pendingLink,consumeLink={pendingLink=null},openNotifications=openNotifications,onNotificationsOpened={openNotifications=false},openMusic=openMusic,onMusicOpened={openMusic=false},sharedTrack=sharedTrack,onSharedTrackOpened={sharedTrack=null},conversationRequest=conversationRequest,onConversationOpened={conversationRequest=null},destinationRequest=destinationRequest,onDestinationOpened={destinationRequest=null})}};UpdatePrompt()}}}
 }
 override fun onNewIntent(intent:android.content.Intent){super.onNewIntent(intent);setIntent(intent);readConversationIntent(intent);readDestinationIntent(intent);if(intent.action==OPEN_NOTIFICATIONS)openNotifications=true;if(intent.action==OPEN_MUSIC)openMusic=true;MusicLinks.request(intent.dataString,BuildConfig.SERVER_URL)?.let{sharedTrack=it}}
 override fun onSaveInstanceState(outState:Bundle){outState.putLong("notificationOwner",conversationRequest?.first?:0);outState.putLong("notificationChat",conversationRequest?.second?:0);outState.putBoolean("openMusic",openMusic);outState.putBoolean("openNotifications",openNotifications);outState.putString("sharedTrack",sharedTrack);outState.putString("pendingLink",pendingLink);outState.putString("destinationRequest",destinationRequest);super.onSaveInstanceState(outState)}
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun MobileApp(vm:MobileModel=viewModel(),openNotifications:Boolean=false,onNotificationsOpened:()->Unit={},openMusic:Boolean=false,onMusicOpened:()->Unit={},sharedTrack:String?=null,onSharedTrackOpened:()->Unit={},conversationRequest:Pair<Long,Long>?=null,onConversationOpened:()->Unit={},destinationRequest:String?=null,onDestinationOpened:()->Unit={},pendingLink:String?=null,consumeLink:()->Unit={}){
 var mesh by remember{mutableStateOf(false)}
 if(mesh){BackHandler{mesh=false};MeshScreen(onClose={mesh=false});return}
 val widgetContext=LocalContext.current.applicationContext
 LaunchedEffect(vm.ready,vm.recordingOwner) {
  SocialWidget.reset(widgetContext)
  if(vm.ready && vm.recordingOwner>0) {
   AutoDiagnostics.owner(widgetContext,vm.recordingOwner.toString())
   AutoDiagnostics.startup(widgetContext,vm.recordingOwner)
  }
 }
 var accounts by remember { mutableStateOf(false) }
 if (vm.switchingAccount) {
  Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
  return
 }
 if (accounts) AccountPicker(vm) { accounts = false }
 if(!vm.ready){AuthScreen(vm,onMesh={mesh=true},onAccounts={accounts=true});return}
 key(vm.api) {
 val linkContext=LocalContext.current
 LaunchedEffect(pendingLink) {
  pendingLink?.let { path -> consumeLink(); openSection(linkContext,path) }
 }
 NotificationOnboarding()
 val lifecycle=LocalLifecycleOwner.current
 LaunchedEffect(lifecycle,vm.recordingOwner){
  val visible={lifecycle.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)}
  launch{vm.watchRealtime(visible)}
  launch{vm.calls.listen(vm.recordingOwner,visible){vm.realtime.connected.value}}
  lifecycle.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED){
   vm.calls.changed()
   launch{vm.watchOutbox()}
   while(true){vm.syncOnce();delay(30000)}
  }
 }
 var pickerOwner by androidx.compose.runtime.saveable.rememberSaveable{mutableStateOf(0L)}
 var pickerChat by androidx.compose.runtime.saveable.rememberSaveable{mutableStateOf(0L)}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->
  val owner=pickerOwner;val chat=pickerChat;pickerOwner=0;pickerChat=0
  if(uris.isNotEmpty())vm.attachFiles(owner,chat,uris)
 }
 var confirmExit by remember{mutableStateOf(false)}
 if(confirmExit)AlertDialog(onDismissRequest={confirmExit=false},title={Text("Выйти?")},text={Text("Локальная история и неотправленные сообщения этого аккаунта будут удалены с устройства.")},confirmButton={TextButton(onClick={confirmExit=false;vm.logout()}){Text("Выйти")}},dismissButton={TextButton(onClick={confirmExit=false}){Text("Отмена")}})
 val sections = remember { widgetContext.getSharedPreferences("sections", android.content.Context.MODE_PRIVATE) }
 val sectionKey = "section-" + vm.recordingOwner
 val section = remember(sectionKey) { restoredSection(sections.getString(sectionKey, null)) }
 val initialDirectory = tabDirectories[section].orEmpty()
 var tab by androidx.compose.runtime.saveable.rememberSaveable(sectionKey){mutableStateOf(if(initialDirectory.isEmpty()) section else "Меню")}
 var communitySlug by androidx.compose.runtime.saveable.rememberSaveable{mutableStateOf("")}
 var directory by androidx.compose.runtime.saveable.rememberSaveable(sectionKey){mutableStateOf(initialDirectory)}
 var newFeedPost by remember(vm.recordingOwner){mutableStateOf(false)}
 var newAssistantDialog by remember{mutableStateOf(false)}
 var assistantCanStartNewDialog by remember{mutableStateOf(false)}
 var settings by androidx.compose.runtime.saveable.rememberSaveable(sectionKey){mutableStateOf(tab=="Меню")}
 var searching by androidx.compose.runtime.saveable.rememberSaveable(sectionKey){mutableStateOf(tab=="Поиск")}
 var query by remember{mutableStateOf("")}
 val context=LocalContext.current

 val music=remember(vm.api){MusicSession.get(context)}
 if(vm.ready)AudienceObserver(vm.api,tab,directory)
 vm.newConversation?.let{CreateChatDialog(vm,it)}
 var fullMusic by androidx.compose.runtime.saveable.rememberSaveable{mutableStateOf(false)}
 var showMusicDownloads by androidx.compose.runtime.saveable.rememberSaveable(sectionKey) { mutableStateOf(false) }
 var chatInfo by remember{mutableStateOf(false)}
 if(chatInfo&&vm.selected!=null)FullChatInformation(vm){chatInfo=false}
 LaunchedEffect(music){music.activate()}
 LaunchedEffect(openMusic){if(openMusic){showMusicDownloads=false;fullMusic=true;onMusicOpened()}}
 var sharedError by remember(sharedTrack){mutableStateOf("")}
 var sharedRetry by remember{mutableIntStateOf(0)}
 LaunchedEffect(sharedTrack,sharedRetry){sharedTrack?.let{id->
  sharedError=""
  try{music.activate();val track=vm.api.request("/tracks/${id.substringBefore('?')}");music.openShared(track, MusicLinks.fragment(id, track.optInt("duration_sec")));fullMusic=true;onSharedTrackOpened()}
  catch(e:kotlinx.coroutines.CancellationException){throw e}
  catch(e:Exception){sharedError=if(e is ApiFailure&&e.status==404)"Трек удалён или недоступен вашему аккаунту."else "Не удалось открыть трек. Проверьте подключение и повторите."}
 }}
 if(sharedError.isNotEmpty())AlertDialog(onDismissRequest=onSharedTrackOpened,title={Text("Трек по ссылке")},text={Text(sharedError)},confirmButton={TextButton(onClick={sharedRetry++}){Text("Повторить")}},dismissButton={TextButton(onClick=onSharedTrackOpened){Text("Закрыть")}})


 if(fullMusic)MusicFull(vm.api,music,onClose={fullMusic=false})
 if(showMusicDownloads) MusicDownloadCenter(music) { showMusicDownloads = false }
 fun selectTab(destination: String) {
  if (destination !in mainDestinations) return
  vm.back()
  chatInfo=false
  communitySlug=""
  fullMusic=false
  showMusicDownloads=false
  directory=tabDirectories[destination].orEmpty()
  tab=if(directory.isEmpty())destination else "Меню"
  settings=tab=="Меню"
  searching=tab=="Поиск"
  query=""
 }
 val config=androidx.compose.ui.platform.LocalConfiguration.current
 val rail=railFits(config.screenWidthDp,config.screenHeightDp)
 val activeTab=tabDirectories.entries.firstOrNull{it.value==directory}?.key ?: tab
 LaunchedEffect(sectionKey, activeTab) {
  if(vm.recordingOwner > 0 && activeTab in mainDestinations) sections.edit().putString(sectionKey, activeTab).apply()
 }
 val unread=vm.chats.sumOf{it.unread}
 LaunchedEffect(vm.recordingOwner,unread,directory) { MessagesWidget().update(widgetContext,unread) }
 LaunchedEffect(destinationRequest){destinationRequest?.let{destination->
  if (destination == MusicDownloadNotifications.OPEN_DOWNLOADS) {
   fullMusic = false
   showMusicDownloads = true
  } else selectTab(destination)
  onDestinationOpened()
 }}
 LaunchedEffect(openNotifications){if(openNotifications){selectTab("Уведомления");onNotificationsOpened()}}
 LaunchedEffect(conversationRequest,vm.busy){conversationRequest?.let{(owner,id)->if(!vm.busy){
  if(vm.recordingOwner==owner){directory="";communitySlug="";settings=false;searching=false;tab="Чаты";vm.open(vm.chats.find{it.id==id}?:Chat(id,"Беседа","",0))}
  onConversationOpened()
 }}}
 BackHandler(directory.isNotBlank()){directory=""}
 BackHandler(communitySlug.isNotBlank()){communitySlug=""}
 BackHandler(vm.selected!=null){vm.back()}
 val keyboardVisible=WindowInsets.ime.getBottom(androidx.compose.ui.platform.LocalDensity.current)>0
 Row(Modifier.fillMaxSize()){
 if(rail && vm.selected==null)SocialRail(activeTab,unread,::selectTab)
 Scaffold(modifier=Modifier.weight(1f).imePadding(),topBar={
 if(vm.selected!=null){if(vm.selectedIds.isEmpty())ChatHeader(vm,onInfo={chatInfo=true})}
 else if(directory!="settings"&&directory!="music"&&tab!="Клипы")SocialAppBar(tab,directory,
  onBack={directory="";communitySlug=""},
  onSearch={directory="";communitySlug="";tab="Поиск";settings=false;searching=true},
  onNotifications={selectTab("Уведомления")},
  onCreatePost={newFeedPost=true},
  onCreateChat={vm.newConversation=NewConversation(vm.recordingOwner)},onNewAssistantDialog={newAssistantDialog=true},assistantCanStartNewDialog=assistantCanStartNewDialog)
 },bottomBar={if(vm.ready && vm.selected==null&&!keyboardVisible)Column{
  MusicMini(vm.api,music,onOpen={fullMusic=true})
  if(!rail)SocialBottomBar(activeTab,unread,::selectTab)
 }}){padding->Column(Modifier.padding(padding).consumeWindowInsets(padding)
 .sectionEntrance(listOf(tab, directory, communitySlug, vm.selected?.id)).padding(horizontal=if(vm.selected!=null)0.dp else if(tab=="Главная"||tab=="Клипы"||directory in listOf("settings","music","videos","assistant","studio"))0.dp else if(tab=="Чаты")0.dp else 12.dp).fillMaxSize(),verticalArrangement=Arrangement.spacedBy(if(vm.selected!=null||tab=="Чаты")0.dp else 12.dp)){
 if(vm.busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(vm.error.isNotBlank())Text(vm.error,Modifier.padding(horizontal=16.dp),color=MaterialTheme.colorScheme.error)
 if(tab=="Главная" && directory.isBlank() && vm.selected==null && !settings && !searching){ReleaseNotice()}
 if(vm.syncProblem.isNotBlank() && (vm.selected!=null || (tab=="Чаты" && directory.isBlank() && !settings && !searching)))SyncNotice(vm.syncProblem,vm.syncing||vm.busy){vm.refresh()}

 if(directory=="calls"){NativeCalls(vm)
 }else if(directory=="nearby"){
  NativeServices(vm.api, "nearby", onBack={directory=""}, onMesh={mesh=true}, onConversation={id ->
   directory="";settings=false;searching=false;tab="Чаты"
   vm.open(vm.chats.find { it.id == id } ?: Chat(id,"SocialNet","",0))
  })
 }else if(directory=="ideas"){key(vm.api,vm.recordingOwner){NativeIdeas(vm.api)}
 }else if(directory=="studio"){CreatorStudio(vm.api)
 }else if(directory=="assistant"){NativeAssistant(vm.api,ownerId=vm.recordingOwner,newDialogRequest=newAssistantDialog,onNewDialogHandled={newAssistantDialog=false},onCanStartNewDialog={assistantCanStartNewDialog=it})}else if(directory=="settings"){NativeSettings(vm.api,ownerId=vm.recordingOwner,onBack={directory=""},onLogout={confirmExit=true})}else if(directory=="videos"){NativeVideos(vm.api)}else if(directory=="music"){NativeMusic(vm.api,music,onBack={directory="";communitySlug=""},onDownloads={showMusicDownloads=true},onFull={fullMusic=true})}else if(communitySlug.isNotBlank()){key(communitySlug){CommunityScreen(vm.api,communitySlug,onBack={communitySlug=""})}}else if(directory=="notifications"){NativeNotifications(vm.api){id,actor->directory="";settings=false;searching=false;tab="Чаты";vm.open(vm.chats.find{it.id==id}?:Chat(id,actor?.optString("first_name")?:"SocialNet","",0,username=actor?.optString("username").orEmpty(),peerId=actor?.optLong("id")?:0))}}else if(vm.selected==null&&(tab=="Поиск"||directory.isNotBlank())){NativeDirectory(vm.api,if(tab=="Поиск")"search" else directory,onCall={vm.calls.dial(vm.recordingOwner,it.toContact(),false)},onOpen={path->if(path.startsWith("c/"))communitySlug=path.removePrefix("c/") else openSection(context,path)})}else if(vm.selected==null&&(tab=="Главная"||tab=="Клипы")){key(tab){if(tab=="Клипы")NativeClips(vm.api, onBack = { selectTab("Главная") })else NativeFeed(vm.api,postRequested=newFeedPost,onPostRequestHandled={newFeedPost=false})}}else if(settings && vm.selected==null){
 SocialMenu(vm.name,vm.api,onAccounts={accounts=true},onOpen={path->if(path in listOf("feed","im","clips")){directory="";settings=false;searching=false;tab=when(path){"feed"->"Главная";"im"->"Чаты";else->"Клипы"}}else if(path=="calls")directory="calls" else if(path=="ideas")directory="ideas" else if(path=="studio")directory="studio" else if(path=="assistant")directory="assistant" else if(path=="nearby")directory="nearby" else if(path=="music")directory="music" else if(path=="settings")directory="settings" else if(path=="notifications")directory="notifications" else if(path=="videos")directory="videos" else if(path=="communities")directory="communities" else if(path=="friends")directory="friends" else if(path=="search"){directory="";selectTab("Поиск")} else openSection(context,path)},onLogout={confirmExit=true})
 }else{
 ChatContent(vm,onAttach={pickerOwner=vm.recordingOwner;pickerChat=vm.selected?.id?:0;picker.launch(arrayOf("*/*"))})
 }
 }}
 }
 CallOverlay(vm)
 }
}
