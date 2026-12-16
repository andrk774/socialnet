package com.socialnet.mobile

import android.graphics.BitmapFactory
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import kotlinx.coroutines.*
import org.json.JSONObject

fun JSONObject.objectItems(key:String="items")=optJSONArray(key)?.let{a->(0 until a.length()).map{a.getJSONObject(it)}}?:emptyList()
@Composable fun RemoteArtwork(api:SocialnetApi,url:String,modifier:Modifier=Modifier,fit:Boolean=false){
 var bitmap by remember(url){mutableStateOf<android.graphics.Bitmap?>(null)}
 LaunchedEffect(url){if(url.isNotBlank())try{val bytes=api.download(api.mediaPath(url));bitmap=withContext(Dispatchers.Default){BitmapFactory.decodeByteArray(bytes,0,bytes.size)}}catch(e:CancellationException){throw e}catch(_:Exception){}}
 Box(modifier.background(MaterialTheme.colorScheme.surfaceContainerHigh),contentAlignment=Alignment.Center){bitmap?.let{Image(it.asImageBitmap(),null,Modifier.fillMaxSize(),contentScale=if(fit)ContentScale.Fit else ContentScale.Crop)}?:Icon(Icons.Default.Image,null,tint=MaterialTheme.colorScheme.onSurfaceVariant)}
}
@Composable fun SectionTabs(labels:List<String>,selected:Int,onSelect:(Int)->Unit){Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).background(Color.White)){labels.forEachIndexed{i,label->Column(Modifier.clickable{onSelect(i)}.padding(horizontal=18.dp),horizontalAlignment=Alignment.CenterHorizontally){Text(label,Modifier.padding(vertical=16.dp),color=if(i==selected)Color.Black else Color(0xFF818C99),style=MaterialTheme.typography.titleMedium);Box(Modifier.height(3.dp).width(64.dp).background(if(i==selected)Color(0xFF2787F5)else Color.Transparent,RoundedCornerShape(2.dp)))}}}
}
private fun videoTime(seconds:Int)=if(seconds>=3600)"${seconds/3600}:${(seconds/60%60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}" else "${seconds/60}:${(seconds%60).toString().padStart(2,'0')}"
@Composable fun NativeVideos(api:SocialnetApi){
 var uploading by remember{mutableStateOf(false)}
 var tab by remember{mutableStateOf(0)};var query by remember{mutableStateOf("")};var videos by remember{mutableStateOf(listOf<JSONObject>())};var selected by remember{mutableStateOf<JSONObject?>(null)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var cursor by remember{mutableStateOf<String?>(null)};var reload by remember{mutableIntStateOf(0)}
 val scope=rememberCoroutineScope()
 val context=LocalContext.current
 suspend fun load(reset:Boolean){busy=true;error="";try{
 if(tab==3){videos=OfflineVideo.open(context,api).videos();cursor=null;return}
 val suffix=if(!reset&&cursor!=null)"&before=$cursor"else "";val data=when(tab){0->{val id=api.request("/users/me").getLong("id");api.request("/users/$id/videos?limit=30$suffix")};1->api.request("/feed?mode=interests&limit=30$suffix");else->api.request("/video-history")};val rows=when(tab){1->data.objectItems().flatMap{p->p.objectItems("videos").map{v->JSONObject(v.toString()).put("author",p.optJSONObject("community")?.optString("name")?:p.optJSONObject("author")?.let{it.optString("first_name")+" "+it.optString("last_name")}).put("created_at",p.optString("created_at"))}};2->data.objectItems().mapNotNull{it.optJSONObject("video")};else->data.objectItems()};videos=((if(reset)emptyList()else videos)+rows).distinctBy{it.optString("id")};cursor=if(data.isNull("next_cursor"))null else data.optString("next_cursor").ifBlank{null}}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}
 LaunchedEffect(tab,reload){videos=emptyList();cursor=null;load(true)}
 if(uploading)MediaUploadDialog(api,"video",onClose={uploading=false},onDone={uploading=false;reload++})
 Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface)){
 MediaTabs(listOf("Моё","Для вас","История","Скачанные"),tab){tab=it}
 Row(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
 SocialSearch(query,{query=it},"Поиск в разделе",Modifier.weight(1f))
 FilledTonalIconButton(onClick={uploading=true}){Icon(Icons.Default.Add,"Загрузить видео")}
 }
 LazyColumn(Modifier.weight(1f)){
 if(busy)item{LinearProgressIndicator(Modifier.fillMaxWidth())}
 if(error.isNotBlank())item{MangoStatus("Не удалось открыть видео",error){reload++}}
 if(videos.none{it.optString("title").contains(query,true)}&&!busy&&error.isBlank())item{MediaEmpty(Icons.Default.VideoLibrary,if(query.isNotBlank())"Ничего не найдено"else if(tab==3)"Скачанные видео"else if(tab==2)"История просмотров"else if(tab==1)"Новые видео появятся здесь"else "Здесь будут ваши видео",if(query.isNotBlank())"Измените запрос или выберите другой раздел."else if(tab==3)"Откройте видео и нажмите «Скачать для просмотра без сети»."else if(tab==2)"Посмотренные ролики появятся здесь."else if(tab==1)"В доступных публикациях пока нет роликов."else "Загрузите ролик или откройте вкладку «Для вас».",if(tab==0&&query.isBlank())"Загрузить видео"else null){uploading=true}}
 items(videos.filter{it.optString("title").contains(query,true)},key={it.optString("id")}){v->Column(Modifier.padding(horizontal=12.dp,vertical=8.dp).clip(RoundedCornerShape(20.dp)).background(MaterialTheme.colorScheme.surfaceContainerLow).clickable(enabled=v.optString("status")=="ready"){selected=v}){
 Box{RemoteArtwork(api,if(tab==3)"" else v.optString("poster_url"),Modifier.fillMaxWidth().aspectRatio(16f/9f));Surface(Modifier.align(Alignment.BottomEnd).padding(8.dp),color=Color.Black.copy(alpha=.65f),contentColor=Color.White,shape=RoundedCornerShape(4.dp)){Text(videoTime(v.optInt("duration_sec")),Modifier.padding(horizontal=6.dp,vertical=2.dp))};Icon(Icons.Default.PlayCircle,"Смотреть",Modifier.align(Alignment.Center).size(48.dp),tint=Color.White)}
 if(v.optString("status")!="ready")Text(if(v.optString("status")=="failed")"Ошибка обработки"else "Обрабатывается",Modifier.padding(horizontal=12.dp))
 Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.CenterVertically){Box(Modifier.size(38.dp).background(MaterialTheme.colorScheme.primaryContainer,CircleShape),contentAlignment=Alignment.Center){Icon(Icons.Default.Person,null,tint=MaterialTheme.colorScheme.primary)};Column(Modifier.weight(1f)){Text(v.optString("title"),style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold,maxLines=2,overflow=TextOverflow.Ellipsis);Text(v.optString("author").ifBlank{if(tab==0)"Моё видео"else "Видео SocialNet"},color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.bodySmall)}}
 }}
 if(cursor!=null&&!busy)item{TextButton(onClick={scope.launch{load(false)}}){Text("Показать ещё")}}
 }
 }
 selected?.let{v->VideoDetail(api,v){selected=null;if(tab==3)reload++}}
}
