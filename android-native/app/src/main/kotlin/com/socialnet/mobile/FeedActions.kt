package com.socialnet.mobile
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject
import org.json.JSONArray

private fun failure(e:Exception)=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в аккаунте на сайте socialnet."else e.message.orEmpty()
@Composable internal fun FeedPreferencesEditor(api:SocialnetApi,onClose:()->Unit,onSaved:()->Unit){
 val scope=rememberCoroutineScope()
 var text by remember{mutableStateOf("")}
 var prefs by remember{mutableStateOf<JSONObject?>(null)}
 var busy by remember{mutableStateOf(false)}
 var error by remember{mutableStateOf("")}
 LaunchedEffect(api){
  try{
   prefs=api.request("/feed/preferences")
   text=prefs!!.optJSONArray("topics")?.let{a->(0 until a.length()).joinToString(", "){a.getString(it)}}.orEmpty()
  }catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}
 }
 AlertDialog(onDismissRequest={if(!busy)onClose()},title={Text("Интересы")},text={
  Column(Modifier.verticalScroll(rememberScrollState())){
   if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
   if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
   SocialTextField(text,{text=it.take(4000)},label={Text("Темы через запятую")},enabled=!busy&&prefs!=null)
  }
 },confirmButton={
  TextButton(enabled=!busy&&prefs!=null,onClick={
   busy=true;error=""
   scope.launch{
    try{
     val topics=text.split(',').map{it.trim().removePrefix("#")}.filter{it.isNotBlank()}
     api.update("/feed/preferences",JSONObject(prefs.toString()).put("topics",JSONArray(topics)))
     onSaved()
    }catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}finally{busy=false}
   }
  }){Text("Сохранить")}
 },dismissButton={TextButton(onClick=onClose,enabled=!busy){Text("Отмена")}})
}
@Composable fun FeedStories(api:SocialnetApi,revision:Int,onSaved:()->Unit){
 var videoStory by remember{mutableStateOf<JSONObject?>(null)}
 var groups by remember{mutableStateOf(emptyList<JSONObject>())};var error by remember{mutableStateOf("")};var create by remember{mutableStateOf(false)};var viewing by remember{mutableStateOf<JSONObject?>(null)}
 LaunchedEffect(revision){try{groups=api.request("/stories/feed").objectItems();error=""}catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}}
 Column(Modifier.padding(horizontal=16.dp,vertical=8.dp)){Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){
 Column(Modifier.width(84.dp).clickable{create=true},horizontalAlignment=Alignment.CenterHorizontally){Surface(shape=CircleShape,color=MaterialTheme.colorScheme.primaryContainer,modifier=Modifier.size(68.dp)){Box(contentAlignment=Alignment.Center){Icon(Icons.Default.Add,"Добавить историю")}};Text("История",style=MaterialTheme.typography.labelMedium)}
 groups.filter{it.objectItems("stories").isNotEmpty()}.forEach{g->Column(Modifier.width(84.dp).clickable{viewing=g},horizontalAlignment=Alignment.CenterHorizontally){RemoteArtwork(api,g.optJSONObject("author")?.optString("avatar_url").orEmpty(),Modifier.size(68.dp).border(2.dp,if(g.optBoolean("all_seen"))MaterialTheme.colorScheme.outline else MaterialTheme.colorScheme.primary,CircleShape).padding(4.dp).clip(CircleShape));Text(g.optJSONObject("author")?.optString("first_name").orEmpty(),maxLines=1,style=MaterialTheme.typography.labelMedium)}}}
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 }
 if(create)StoryComposer(api,onClose={create=false},onSaved={create=false;onSaved()})
 viewing?.let{group->StoryViewer(api,group){viewing=null;onSaved()}}
 videoStory?.let{v->VideoDetail(api,v){videoStory=null}}
}
