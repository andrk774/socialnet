package com.socialnet.mobile

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

internal fun musicListFormat(filename:String, text:String):String {
 val extension=filename.substringAfterLast('.',"").lowercase()
 if(extension in setOf("txt","json","csv","m3u","m3u8"))return extension
 val s=text.removePrefix("\uFEFF").trimStart()
 return when {
  s.startsWith("{")||s.startsWith("[")->"json"
  s.startsWith("#EXT",true)->"m3u"
  s.lineSequence().firstOrNull()?.let{it.contains(';')||it.contains(',')}==true->"csv"
  else->"txt"
 }
}

internal fun readMusicList(input:java.io.InputStream):String {
 val data=java.io.ByteArrayOutputStream()
 val buf=ByteArray(8192)
 while(true){
  val count=input.read(buf);if(count<0)break
  require(data.size()+count<=524288)
  data.write(buf,0,count)
 }
 return data.toByteArray().decodeToString(throwOnInvalidSequence=true).also{require(it.isNotBlank())}
}

internal suspend fun SocialnetApi.matchTransferTracks(owner:String,entries:List<MusicTransferEntry>,offset:Int=0):List<JSONObject> {
 val records=JSONArray()
 for(entry in entries)records.put(JSONObject().put("artist",entry.artist).put("title",entry.title))
 val payload=JSONObject().put("format","json").put("text",records.toString())
 if(offset>0)payload.put("choice_offset",offset)
 return libraryImport(owner,"preview",payload).objectItems().also{check(it.size==entries.size)}
}

private fun nameOf(v:JSONObject)=listOf(v.optString("artist"),v.optString("title")).filter{it.isNotBlank()}.joinToString(" — ")
private fun statusLabel(s:String)=when(s){
 "ready"->R.string.transfer_ready
 "choose"->R.string.transfer_choose
 "duplicate"->R.string.transfer_duplicate
 "missing"->R.string.transfer_missing
 "imported"->R.string.transfer_imported
 "existing"->R.string.transfer_existing
 "album"->R.string.transfer_album
 "artist"->R.string.transfer_artist
 "track"->R.string.transfer_track
 else->R.string.transfer_skipped
}
private data class MusicRow(val item:JSONObject,val status:String,val choices:List<JSONObject>,val choice:String,val enabled:Boolean,val nextOffset:Int){
 val include get()=enabled&&(status=="ready"||status=="choose"&&choice.isNotBlank())
 fun payload()=JSONObject(item.toString()).put("track_id",choice).put("skip",!include&&status!="missing")
}

@Composable internal fun MusicListImport(api:SocialnetApi,close:()->Unit){
 val context=LocalContext.current
 val scope=rememberCoroutineScope()
 val queue=remember{context.getSharedPreferences("music-list-pending",0)}
 var key by remember{mutableStateOf("")}
 var owner by remember{mutableStateOf("")}
 var pending by remember{mutableStateOf("")}
 var busy by remember{mutableStateOf(false)}
 var info by remember{mutableIntStateOf(0)}
 var source by remember{mutableStateOf("file")}
 var expanded by remember{mutableStateOf(false)}
 var title by remember{mutableStateOf("")}
 var input by remember{mutableStateOf("")}
 var filename by remember{mutableStateOf("")}
 var id by remember{mutableStateOf("")}
 var rows by remember{mutableStateOf(emptyList<MusicRow>())}
 var report by remember{mutableStateOf<JSONObject?>(null)}
 var saved by remember{mutableStateOf<List<JSONObject>?>(null)}
 var more by remember{mutableStateOf(false)}
 val options=mapOf("file" to stringResource(R.string.transfer_formats),
   "deezer" to "Deezer · "+stringResource(R.string.transfer_list),
   "deezer-tracks" to "Deezer · "+stringResource(R.string.transfer_songs),
   "deezer-artists" to "Deezer · "+stringResource(R.string.transfer_artists),
   "deezer-albums" to "Deezer · "+stringResource(R.string.transfer_albums),
   "audius" to "Audius · "+stringResource(R.string.transfer_list))
 fun reset(){rows=emptyList();report=null;info=0;saved=null}
 suspend fun execute(task:suspend ()->Unit){
  busy=true;info=0
  try{task()}catch(e:CancellationException){throw e}
  catch(e:Exception){info=when{
   e is IllegalArgumentException||e is java.nio.charset.CharacterCodingException||e is ApiFailure&&e.status==422->R.string.transfer_invalid
   e is ApiFailure&&e.status==502->R.string.transfer_unavailable
   else->R.string.transfer_failure
  }}finally{busy=false}
 }
 suspend fun identify(){
  val current=api.request("/users/me",allowOffline=false).getString("id")
  val account=BuildConfig.SERVER_URL+"#"+current
  check(key.isBlank()||key==account)
  key=account;owner=current;pending=queue.getString(key,"").orEmpty()
 }
 LaunchedEffect(api){execute{identify()}}
 fun loadFavorites(append:Boolean=false){
  scope.launch{execute{
   identify()
   val old=if(append)saved.orEmpty() else emptyList()
   val res=api.request("/music/imports/favorites?limit=50&offset="+old.size,allowOffline=false)
   saved=old+res.objectItems();more=res.optBoolean("more")
  }}
 }
 fun confirm(json:String){
  scope.launch{execute{
   check(owner.isNotBlank())
   val value=JSONObject(json)
   withContext(Dispatchers.IO){check(queue.edit().putString(key,json).commit())}
   pending=json
   var attempts=0
   while(true){
    try{
     report=api.libraryImport(owner,"apply",value)
     break
    }catch(e:IOException){
     if(++attempts>=5)throw e
     info=R.string.transfer_offline
     delay(1000L shl attempts)
    }
   }
   queue.edit().remove(key).apply()
   pending="";info=0;rows=emptyList();saved=null
  }}
 }
 val export=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")){uri->
  val json=report?.toString(2)
  if(uri!=null&&json!=null)scope.launch{execute{
   withContext(Dispatchers.IO){checkNotNull(context.contentResolver.openOutputStream(uri)).use{it.write(json.toByteArray())}}
   info=R.string.transfer_done
  }}
 }
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
  if(uri!=null)scope.launch{execute{
   reset();filename="";input=""
   val pair=withContext(Dispatchers.IO){
    val col=android.provider.OpenableColumns.DISPLAY_NAME
    val name=context.contentResolver.query(uri,arrayOf(col),null,null,null)?.use{c->if(c.moveToFirst())c.getString(0) else null}.orEmpty()
    name to requireNotNull(context.contentResolver.openInputStream(uri)).use{readMusicList(it)}
   }
   filename=pair.first;input=pair.second
   title=filename.substringBeforeLast('.').take(100)
  }}
 }
 val selected=rows.count{it.include}
 Dialog(onDismissRequest=close,properties=DialogProperties(usePlatformDefaultWidth=false)){
  Surface(Modifier.fillMaxSize()){
   Column(Modifier.fillMaxSize().systemBarsPadding().imePadding().padding(horizontal=16.dp)){
    Row(verticalAlignment=Alignment.CenterVertically){
     TextButton(onClick=close){Text(stringResource(R.string.transfer_back))}
     Text(stringResource(R.string.transfer_entry),style=MaterialTheme.typography.titleLarge)
    }
    if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
    if(info!=0)Text(stringResource(info),color=MaterialTheme.colorScheme.primary)
    LazyColumn(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(10.dp),contentPadding=PaddingValues(vertical=12.dp)){
     item{
      if(pending.isNotEmpty()&&!busy){
       Button(onClick={confirm(pending)}){Text(stringResource(R.string.transfer_retry))}
       TextButton(onClick={queue.edit().remove(key).apply();pending=""}){Text(stringResource(R.string.transfer_discard))}
      }
      Text(stringResource(R.string.transfer_hint),style=MaterialTheme.typography.bodyMedium)
      Box{
       OutlinedButton(enabled=!busy,onClick={expanded=true},modifier=Modifier.fillMaxWidth()){Text(options.getValue(source)+" ▾")}
       SocialDropdownMenu(expanded=expanded,onDismissRequest={expanded=false}){
        options.forEach{(k,v)->SocialDropdownMenuItem(text={Text(v)},onClick={source=k;expanded=false;reset();id="";title=""})}
       }
      }
      if(source=="file"){
       OutlinedButton(enabled=!busy,onClick={picker.launch(arrayOf("*/*"))}){Text(stringResource(R.string.transfer_file))}
       if(filename.isNotBlank()){
        Text(filename)
        TextButton(enabled=!busy,onClick={reset();filename="";input="";title=""}){Text(stringResource(R.string.transfer_remove))}
       }else SocialTextField(input,{reset();filename="";input=it.take(524289)},Modifier.fillMaxWidth(),enabled=!busy,label={Text(stringResource(R.string.transfer_data))},maxLines=3)
      }else SocialTextField(id,{reset();id=it.take(40)},Modifier.fillMaxWidth(),enabled=!busy,singleLine=true,label={Text(stringResource(if(source.startsWith("deezer-"))R.string.transfer_profile else R.string.transfer_id))})
      SocialTextField(title,{reset();title=it.take(100)},Modifier.fillMaxWidth(),enabled=!busy,label={Text(stringResource(R.string.transfer_playlist))},singleLine=true)
      Button(enabled=!busy&&(if(source=="file")input.isNotBlank() else id.isNotBlank()),modifier=Modifier.fillMaxWidth(),onClick={
       scope.launch{execute{
        reset();identify()
        val file=source=="file"
        if(file)require(input.toByteArray().size<=524288)
        val payload=JSONObject().put("format",if(file)musicListFormat(filename,input) else source)
         .put("text",if(file)input else "").put("source_id",if(file)"" else id.trim()).put("name",title.ifBlank{if(file)"SocialNet" else options.getValue(source)})
        val res=api.libraryImport(owner,"preview",payload)
        rows=res.objectItems().map{r->
         val value=r.getJSONObject("item");val state=r.getString("status")
         MusicRow(value,state,r.objectItems("choices"),value.optString("track_id"),state=="ready",r.optInt("next_choice_offset"))
        }
       }}
      }){Text(stringResource(R.string.transfer_preview))}
      TextButton(enabled=!busy,onClick={if(saved==null)loadFavorites() else saved=null}){Text(stringResource(R.string.transfer_favorites))}
     }
     saved?.let{list->
      if(list.isEmpty())item{Text(stringResource(R.string.transfer_empty))}
      itemsIndexed(list){_,v->
       Row(verticalAlignment=Alignment.CenterVertically){
        Text(nameOf(v)+" · "+stringResource(statusLabel(v.getString("kind"))),Modifier.weight(1f))
        TextButton(enabled=!busy,onClick={scope.launch{execute{
         api.libraryImport(owner,"favorites/remove",v);saved=list-v
        }}}){Text(stringResource(R.string.transfer_remove))}
       }
      }
      if(more)item{TextButton(enabled=!busy,onClick={loadFavorites(true)}){Text(stringResource(R.string.transfer_more))}}
     }
     itemsIndexed(rows){n,r->
      Column{
       Row(verticalAlignment=Alignment.CenterVertically){
        Checkbox(checked=r.include,enabled=!busy&&(r.status=="ready"||r.status=="choose"&&r.choice.isNotBlank()),onCheckedChange={value->rows=rows.toMutableList().also{it[n]=r.copy(enabled=value)}})
        Column{
         Text(nameOf(r.item),style=MaterialTheme.typography.titleMedium)
         Text(r.item.optString("playlist").ifBlank{stringResource(statusLabel(r.item.getString("kind")))}+" · "+stringResource(statusLabel(r.status)))
        }
       }
       if(r.status=="choose")r.choices.forEachIndexed{choice,c->
        val cid=c.getString("id")
        TextButton(enabled=!busy,onClick={rows=rows.toMutableList().also{it[n]=r.copy(choice=cid,enabled=true)}}){
         Text((if(r.choice==cid)"✓ " else "")+"#"+(choice+1)+" · "+c.optInt("seconds")+" "+stringResource(R.string.transfer_seconds))
        }
       }
       if(r.nextOffset>0)TextButton(enabled=!busy,onClick={scope.launch{execute{
        val entry=MusicTransferEntry(r.item.getString("artist"),r.item.getString("title"))
        val page=api.matchTransferTracks(owner,listOf(entry),r.nextOffset).single()
        val choices=(r.choices+page.objectItems("choices")).distinctBy{it.getString("id")}
        rows=rows.toMutableList().also{it[n]=r.copy(choices=choices,nextOffset=page.optInt("next_choice_offset"))}
       }}}){Text(stringResource(R.string.transfer_more_versions))}
      }
     }
     report?.let{res->
      item{
       val counts=res.getJSONObject("counts")
       for(s in listOf("imported","skipped","missing"))Text(stringResource(statusLabel(s))+" · "+counts.optInt(s))
       OutlinedButton(onClick={export.launch("socialnet-transfer.json")}){Text(stringResource(R.string.transfer_report))}
      }
      itemsIndexed(res.objectItems()){_,r->Text(nameOf(r.getJSONObject("item"))+" · "+stringResource(statusLabel(r.getString("status"))))}
     }
    }
    if(rows.isNotEmpty()){
     Button(enabled=!busy&&pending.isEmpty(),modifier=Modifier.fillMaxWidth(),onClick={
      val data=JSONObject().put("request_id",java.util.UUID.randomUUID().toString()).put("source",if(source=="file")source else source+":"+id.trim()).put("items",JSONArray(rows.map{it.payload()}))
      confirm(data.toString())
     }){Text(if(selected>0)stringResource(R.string.transfer_save)+" · "+selected else stringResource(R.string.transfer_summary))}
    }
   }
  }
 }
}
