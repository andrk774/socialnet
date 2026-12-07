package com.socialnet.mobile
import androidx.lifecycle.repeatOnLifecycle
import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject
import org.json.JSONArray

@Composable fun NativeNotifications(api:SocialnetApi,onConversation:(Long,JSONObject?)->Unit){
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 var menuID by remember{mutableStateOf<Long?>(null)};var notice by remember{mutableStateOf("")}
 var rows by remember{mutableStateOf(emptyList<JSONObject>())};var cursor by remember{mutableStateOf<String?>(null)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var category by remember{mutableIntStateOf(0)};var settings by remember{mutableStateOf(false)}
 suspend fun load(reset:Boolean){val page=api.request("/notifications?limit=50"+if(!reset&&cursor!=null)"&before=$cursor"else "");rows=((if(reset)emptyList()else rows)+page.objectItems()).distinctBy{it.getLong("id")};cursor=if(page.isNull("next_cursor"))null else page.optString("next_cursor").ifBlank{null}}
 fun action(block:suspend()->Unit){if(busy)return;busy=true;scope.launch{try{error="";block()}catch(e:CancellationException){throw e}catch(e:Exception){error=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в аккаунте."else e.message.orEmpty()}finally{busy=false}}}
 val lifecycle=androidx.lifecycle.compose.LocalLifecycleOwner.current
 LaunchedEffect(lifecycle,api){lifecycle.lifecycle.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED){
  action{load(true)}
  while(true){delay(10000);if(!busy){try{
   val page=api.request("/notifications?limit=50");val fresh=page.objectItems();val freshIDs=fresh.map{it.getLong("id")}.toSet()
   rows=(fresh+rows.filter{it.getLong("id") !in freshIDs}).sortedByDescending{it.getLong("id")}
  }catch(e:CancellationException){throw e}catch(_:Exception){/* Manual refresh reports network errors. */}}}
 }}
 if(settings){androidx.activity.compose.BackHandler{settings=false};NotificationPreferences(api){settings=false};return}
 Column(Modifier.fillMaxSize()){
 NotificationDeliveryStatus{settings=true}
 Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){IconButton(onClick={action{load(true)}},enabled=!busy){Icon(Icons.Default.Refresh,"Обновить")};IconButton(onClick={action{api.request("/notifications/read",JSONObject());load(true)}},enabled=!busy){Icon(Icons.Default.DoneAll,"Прочитать все")};IconButton(onClick={settings=true}){Icon(Icons.Default.Settings,"Настройки уведомлений")}}
 SocialTabs(listOf("Все","Обратная связь","Друзья","Непрочитанные"),category){category=it}
 if(!androidx.core.app.NotificationManagerCompat.from(context).areNotificationsEnabled())Card{Column(Modifier.padding(16.dp)){Text("Включите уведомления",style=MaterialTheme.typography.titleMedium);TextButton(onClick={context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,context.packageName))}){Text("Открыть настройки Android")}}}
 if(notice.isNotBlank())Text(notice,Modifier.padding(horizontal=16.dp),color=MaterialTheme.colorScheme.primary)
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 val shown=rows.filter{when(category){1->it.optString("type") in listOf("like","comment","reply","mention");2->it.optString("type") in listOf("follow","friend_request","friend_accept","friend_accepted");3->!it.optBoolean("read");else->true}}
 if(shown.isEmpty()&&!busy)Text("Уведомлений пока нет",Modifier.padding(16.dp))
 LazyColumn{items(shown,key={it.getLong("id")}){n->val actor=n.optJSONObject("actor");val label=mapOf("admin_service" to "Служебное уведомление","admin_team" to "Личное от команды SocialNet","like" to "Нравится ваша запись","comment" to "Новый комментарий","reply" to "Ответ на комментарий","mention" to "Вас упомянули","follow" to "Новый подписчик","friend_request" to "Заявка в друзья","friend_accept" to "Заявка принята")[n.optString("type")]?:"Новое уведомление"
 ListItem(headlineContent={Text(label)},supportingContent={Column{if(n.optString("body").isNotBlank())Text(n.optString("body"));Text((actor?.let{"${it.optString("first_name")} ${it.optString("last_name")}"}.orEmpty())+"\n"+feedDate(n.optString("created_at")))}},leadingContent={if(actor!=null&&!actor.isNull("avatar_url"))RemoteArtwork(api,actor.optString("avatar_url"),Modifier.size(48.dp).clip(CircleShape))else Icon(Icons.Default.Notifications,null)},trailingContent={Box{
 IconButton(onClick={menuID=n.getLong("id")},enabled=!busy){Icon(Icons.Default.MoreVert,"Действия с уведомлением")}
 SocialDropdownMenu(expanded=menuID==n.getLong("id"),onDismissRequest={menuID=null}){
  SocialDropdownMenuItem(text={Text("Настроить")},leadingIcon={Icon(Icons.Default.Settings,null)},onClick={menuID=null;settings=true})
  SocialDropdownMenuItem(text={Text("Не уведомлять")},leadingIcon={Icon(Icons.Default.NotificationsOff,null)},onClick={menuID=null;action{api.request("/notifications/${n.getLong("id")}/mute",JSONObject());notice="Уведомления этого типа отключены. Вернуть их можно в настройках."}})
  SocialDropdownMenuItem(text={Text("Убрать из списка",color=MaterialTheme.colorScheme.error)},leadingIcon={Icon(Icons.Default.DeleteOutline,null,tint=MaterialTheme.colorScheme.error)},onClick={menuID=null;action{api.update("/notifications/${n.getLong("id")}",JSONObject(),"DELETE");rows=rows.filter{it.getLong("id")!=n.getLong("id")};notice="Уведомление убрано из списка"}})
  if(!n.optBoolean("read"))SocialDropdownMenuItem(text={Text("Отметить прочитанным")},leadingIcon={Icon(Icons.Default.Done,null)},onClick={menuID=null;action{api.request("/notifications/read",JSONObject().put("ids",JSONArray(listOf(n.getLong("id")))));rows=rows.map{if(it.getLong("id")==n.getLong("id"))JSONObject(it.toString()).put("read",true)else it}}})
 }
}},modifier=Modifier.clickable{if(n.optLong("conversation_id")>0){onConversation(n.getLong("conversation_id"),actor)}else{val path=when{!n.isNull("post_id")->"p/${n.getLong("post_id")}";!n.isNull("ride_id")->"rides";!n.isNull("event_id")->"hikes";actor!=null->"u/${actor.optString("username")}";else->"notifications"};openSection(context,path)}})
 };if(cursor!=null)item{TextButton(onClick={action{load(false)}},enabled=!busy){Text("Ещё")}}}
 }
}
