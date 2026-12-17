package com.socialnet.mobile
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.*
import org.json.JSONObject
import org.json.JSONArray

private fun failure(e:Exception)=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в аккаунте на сайте socialnet."else e.message.orEmpty()
@Composable fun FeedEditor(api:SocialnetApi,kind:String,onClose:()->Unit,onSaved:()->Unit){
 if(kind=="story"){StoryComposer(api,onClose,onSaved);return}
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 var text by remember{mutableStateOf("")};var photo by remember{mutableStateOf<android.net.Uri?>(null)};var audience by remember{mutableStateOf("everyone")}
 var prefs by remember{mutableStateOf<JSONObject?>(null)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")}
 var movie by rememberVideoDraft()
 var effects by remember{mutableStateOf(false)}
 var sourcePhoto by remember{mutableStateOf<android.net.Uri?>(null)}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){if(it!=null){movie=null;photo=it;error=""}}
 if(effects){
  StoryEffectsEditor(sourcePhoto,sourcePhoto==null,onClose={effects=false},
   onReady={photo=it;movie=null;effects=false;error=""},
   onVideo={movie=CameraVideoDraft(it);photo=null;effects=false;error=""})
  return
 }
 LaunchedEffect(kind){if(kind=="interests")try{prefs=api.request("/feed/preferences");text=prefs!!.optJSONArray("topics")?.let{a->(0 until a.length()).joinToString(", "){a.getString(it)}}.orEmpty()}catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}}
 AlertDialog(onDismissRequest={if(!busy)onClose()},title={Text(when(kind){"interests"->"Интересы";"story"->"Моя история · 24 часа";else->"Создать запись"})},text={Column(Modifier.verticalScroll(rememberScrollState())){
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 SocialTextField(text,{text=it.take(if(kind=="story")200 else 4000)},label={Text(if(kind=="interests")"Темы через запятую"else "Текст")},enabled=!busy)
 if(kind!="interests")TextButton(onClick={picker.launch("image/*")},enabled=!busy){Icon(Icons.Default.Photo,null);Text(if(photo==null)"Добавить фото"else "Фото выбрано")}
 if(kind=="post"){
  movie?.let{VideoDraftPanel(it,false,busy){movie=null;error=""}}
  TextButton(onClick={sourcePhoto=null;effects=true},enabled=!busy){Icon(Icons.Default.CameraAlt,null);Text("Камера · фото и видео")}
  photo?.let{selected->androidx.compose.ui.viewinterop.AndroidView(factory={android.widget.ImageView(it).apply{scaleType=android.widget.ImageView.ScaleType.FIT_CENTER}},update={it.setImageURI(selected)},modifier=Modifier.fillMaxWidth().height(160.dp));TextButton(onClick={sourcePhoto=selected;effects=true},enabled=!busy){Text("Редактировать фото")}}
 }
 if(kind=="post")Row(Modifier.horizontalScroll(rememberScrollState())){listOf("everyone" to "Все","friends" to "Друзья","only_me" to "Только я").forEach{(key,label)->FilterChip(audience==key,{audience=key},label={Text(label)})}}
 }},confirmButton={TextButton(enabled=!busy&&when(kind){"interests"->prefs!=null;"story"->photo!=null;else->movie?.accepted?:(text.isNotBlank()||photo!=null)},onClick={busy=true;error="";scope.launch{try{
 if(kind=="interests"){val body=JSONObject(prefs.toString()).put("topics",JSONArray(text.split(',').map{it.trim().removePrefix("#")}.filter{it.isNotBlank()}));api.update("/feed/preferences",body)}else{
 val media=photo?.let{uri->val bytes=withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)!!.use{input->val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192);while(true){val n=input.read(buf);if(n<0)break;require(out.size()+n<=10*1024*1024){"Фото должно быть не больше 10 МБ"};out.write(buf,0,n)};out.toByteArray()}};api.upload("/media","photo",context.contentResolver.getType(uri)?:"image/jpeg",bytes).getString("id")}
 val post=JSONObject().put("text",text).put("audience",audience)
 if(media!=null)post.put("photo_ids",JSONArray().put(media))
 movie?.let{post.put("video_ids",JSONArray().put(it.readyId(api)))}
 api.request("/posts",post)
 };onSaved()
 }catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}finally{busy=false}}}){Text(if(kind=="interests")"Сохранить"else "Опубликовать")}},dismissButton={TextButton(onClick=onClose,enabled=!busy){Text("Отмена")}})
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
 if(create)FeedEditor(api,"story",onClose={create=false},onSaved={create=false;onSaved()})
 viewing?.let{group->StoryViewer(api,group){viewing=null;onSaved()}}
 videoStory?.let{v->VideoDetail(api,v){videoStory=null}}
}
