package com.socialnet.mobile
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable fun PlayerPlaylistDialog(api:SocialnetApi,tracks:List<JSONObject>,onClose:()->Unit){
 var lists by remember{mutableStateOf(emptyList<JSONObject>())};var busy by remember{mutableStateOf(true)};var error by remember{mutableStateOf("")};var title by remember{mutableStateOf("")};var created by remember{mutableStateOf<Long?>(null)};val scope=rememberCoroutineScope()
 LaunchedEffect(Unit){try{val me=api.request("/users/me").getLong("id");lists=api.request("/users/$me/playlists").objectItems()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 fun add(id:Long?){scope.launch{busy=true;error="";try{val target=id?:created?:api.request("/playlists",JSONObject().put("title",title.trim())).getLong("id").also{created=it};val existing=api.request("/playlists/$target").objectItems("tracks").map{it.getString("id")}.toSet();tracks.distinctBy{it.getString("id")}.filter{it.getString("id") !in existing}.forEach{api.request("/playlists/$target/tracks",JSONObject().put("track_id",it.getString("id")))};onClose()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}}
 AlertDialog(
  properties=androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth=false),
  modifier=Modifier.fillMaxWidth().padding(20.dp),
  onDismissRequest={if(!busy)onClose()},title={Text("В плейлист · ${tracks.size}")},text={Column{
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 LazyColumn(Modifier.heightIn(max=240.dp)){items(lists,key={it.getLong("id")}){p->TextButton(enabled=!busy,onClick={add(p.getLong("id"))}){Text(p.optString("title"))}}}
 SocialTextField(title,{title=it.take(100)},enabled=!busy&&created==null,label={Text("Новый плейлист")},singleLine=true)
 }},confirmButton={TextButton(enabled=!busy&&title.isNotBlank(),onClick={add(null)}){Text(if(created==null)"Создать и добавить"else "Повторить добавление")}},dismissButton={TextButton(enabled=!busy,onClick=onClose){Text("Закрыть")}})
}
