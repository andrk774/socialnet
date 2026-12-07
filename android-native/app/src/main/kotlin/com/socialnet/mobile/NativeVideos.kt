package com.socialnet.mobile

import android.graphics.BitmapFactory
import android.net.Uri
import android.widget.VideoView
import android.media.MediaPlayer
import androidx.activity.compose.BackHandler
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
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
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
 suspend fun load(reset:Boolean){busy=true;error="";try{val suffix=if(!reset&&cursor!=null)"&before=$cursor"else "";val data=when(tab){0->{val id=api.request("/users/me").getLong("id");api.request("/users/$id/videos?limit=30$suffix")};1->api.request("/feed?mode=interests&limit=30$suffix");else->api.request("/video-history")};val rows=when(tab){1->data.objectItems().flatMap{p->p.objectItems("videos").map{v->JSONObject(v.toString()).put("author",p.optJSONObject("community")?.optString("name")?:p.optJSONObject("author")?.let{it.optString("first_name")+" "+it.optString("last_name")}).put("created_at",p.optString("created_at"))}};2->data.objectItems().mapNotNull{it.optJSONObject("video")};else->data.objectItems()};videos=((if(reset)emptyList()else videos)+rows).distinctBy{it.optString("id")};cursor=if(data.isNull("next_cursor"))null else data.optString("next_cursor").ifBlank{null}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 LaunchedEffect(tab,reload){videos=emptyList();cursor=null;load(true)}
 if(uploading)MediaUploadDialog(api,"video",onClose={uploading=false},onDone={uploading=false;reload++})
 Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface)){
 MediaTabs(listOf("Моё","Для вас","История"),tab){tab=it}
 Row(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
 SocialSearch(query,{query=it},"Поиск в разделе",Modifier.weight(1f))
 FilledTonalIconButton(onClick={uploading=true}){Icon(Icons.Default.Add,"Загрузить видео")}
 }
 LazyColumn(Modifier.weight(1f)){
 if(busy)item{LinearProgressIndicator(Modifier.fillMaxWidth())}
 if(error.isNotBlank())item{Text(error,Modifier.padding(16.dp));TextButton(onClick={reload++}){Text("Повторить")}}
 if(videos.none{it.optString("title").contains(query,true)}&&!busy&&error.isBlank())item{MediaEmpty(Icons.Default.VideoLibrary,if(query.isNotBlank())"Ничего не найдено"else if(tab==2)"История просмотров"else if(tab==1)"Новые видео появятся здесь"else "Здесь будут ваши видео",if(query.isNotBlank())"Измените запрос или выберите другой раздел."else if(tab==2)"Посмотренные ролики появятся здесь."else if(tab==1)"В доступных публикациях пока нет роликов."else "Загрузите ролик или откройте вкладку «Для вас».",if(tab==0&&query.isBlank())"Загрузить видео"else null){uploading=true}}
 items(videos.filter{it.optString("title").contains(query,true)},key={it.optString("id")}){v->Column(Modifier.padding(horizontal=12.dp,vertical=8.dp).clip(RoundedCornerShape(20.dp)).background(MaterialTheme.colorScheme.surfaceContainerLow).clickable(enabled=v.optString("status")=="ready"){selected=v}){
 Box{RemoteArtwork(api,v.optString("poster_url"),Modifier.fillMaxWidth().aspectRatio(16f/9f));Surface(Modifier.align(Alignment.BottomEnd).padding(8.dp),color=Color.Black.copy(alpha=.65f),contentColor=Color.White,shape=RoundedCornerShape(4.dp)){Text(videoTime(v.optInt("duration_sec")),Modifier.padding(horizontal=6.dp,vertical=2.dp))};Icon(Icons.Default.PlayCircle,"Смотреть",Modifier.align(Alignment.Center).size(48.dp),tint=Color.White)}
 if(v.optString("status")!="ready")Text(if(v.optString("status")=="failed")"Ошибка обработки"else "Обрабатывается",Modifier.padding(horizontal=12.dp))
 Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.CenterVertically){Box(Modifier.size(38.dp).background(MaterialTheme.colorScheme.primaryContainer,CircleShape),contentAlignment=Alignment.Center){Icon(Icons.Default.Person,null,tint=MaterialTheme.colorScheme.primary)};Column(Modifier.weight(1f)){Text(v.optString("title"),style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold,maxLines=2,overflow=TextOverflow.Ellipsis);Text(v.optString("author").ifBlank{if(tab==0)"Моё видео"else "Видео SocialNet"},color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.bodySmall)}}
 }}
 if(cursor!=null&&!busy)item{TextButton(onClick={scope.launch{load(false)}}){Text("Показать ещё")}}
 }
 }
 selected?.let{v->VideoDetail(api,v){selected=null}}
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun VideoDetail(api:SocialnetApi,video:JSONObject,onClose:()->Unit){
 val context=LocalContext.current;var player by remember{mutableStateOf<VideoView?>(null)};var media by remember{mutableStateOf<MediaPlayer?>(null)};var prepared by remember{mutableStateOf(false)};var playing by remember{mutableStateOf(false)};var position by remember{mutableIntStateOf(0)};var duration by remember{mutableIntStateOf(0)};var error by remember{mutableStateOf("")};var sheet by remember{mutableStateOf(false)};var expanded by remember{mutableStateOf(false)};var speed by remember{mutableFloatStateOf(1f)};var headers by remember{mutableStateOf<Map<String,String>?>(null)}
 val url=video.optString("mp4_url").ifBlank{video.optString("hls_url")};val owner=androidx.lifecycle.compose.LocalLifecycleOwner.current
 LaunchedEffect(url){try{headers=api.mediaHeaders(url)}catch(e:CancellationException){throw e}catch(_:Exception){error="Видео недоступно"}}
 LaunchedEffect(prepared){while(prepared){position=player?.currentPosition?:0;playing=player?.isPlaying==true;delay(400)}}
 DisposableEffect(owner){val observer=androidx.lifecycle.LifecycleEventObserver{_,event->if(event==androidx.lifecycle.Lifecycle.Event.ON_STOP){player?.pause();playing=false}};owner.lifecycle.addObserver(observer);onDispose{owner.lifecycle.removeObserver(observer);player?.stopPlayback()}}
 fun share(){context.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT,BuildConfig.SERVER_URL.trimEnd('/')+api.mediaPath(url)),"Поделиться видео"))}
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){Surface(Modifier.fillMaxSize(),color=Color(0xFF0B0B0B),contentColor=Color.White){Column(Modifier.fillMaxSize().systemBarsPadding()){
 Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){IconButton(onClick=onClose){Icon(Icons.Default.ArrowBack,"Назад к видео")};Text(video.optString("title"),Modifier.weight(1f),maxLines=1,overflow=TextOverflow.Ellipsis);IconButton(onClick={sheet=true}){Icon(Icons.Default.Settings,"Настройки видео")}}
 Box(if(expanded)Modifier.weight(1f).fillMaxWidth()else Modifier.fillMaxWidth().aspectRatio(16f/9f),contentAlignment=Alignment.Center){
 if(headers!=null&&url.isNotBlank())AndroidView(factory={c->VideoView(c).also{v->player=v;v.setVideoURI(Uri.parse(BuildConfig.SERVER_URL.trimEnd('/')+api.mediaPath(url)),headers);v.setOnPreparedListener{m->media=m;duration=v.duration;prepared=true;MusicSession.get(c).pause();v.start();playing=true};v.setOnErrorListener{_,_,_->error="Не удалось воспроизвести видео";true}}},modifier=Modifier.fillMaxSize())else if(error.isBlank())CircularProgressIndicator()
 }
 if(error.isNotBlank())Text(error,Modifier.padding(16.dp),color=Color(0xFFFFB4AB))
 Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically){IconButton(onClick={if(playing)player?.pause()else player?.start();playing=!playing},enabled=prepared){Icon(if(playing)Icons.Default.Pause else Icons.Default.PlayArrow,"Пуск / пауза")};Text(videoTime(position/1000)+" / "+videoTime(duration/1000),Modifier.weight(1f));IconButton(onClick={expanded=!expanded}){Icon(if(expanded)Icons.Default.FullscreenExit else Icons.Default.Fullscreen,"Размер видео")}}
 Slider(position.toFloat().coerceIn(0f,duration.coerceAtLeast(1).toFloat()),{player?.seekTo(it.toInt());position=it.toInt()},valueRange=0f..duration.coerceAtLeast(1).toFloat(),enabled=prepared,modifier=Modifier.padding(horizontal=16.dp))
 if(!expanded)Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState())){Text(video.optString("title"),style=MaterialTheme.typography.titleLarge);Text(video.optString("created_at").take(10),color=Color.Gray);Spacer(Modifier.height(20.dp));Text(video.optString("author").ifBlank{"Видео socialnet"},style=MaterialTheme.typography.titleMedium);if(video.optString("description").isNotBlank())Text(video.optString("description"),Modifier.padding(vertical=16.dp));TextButton(onClick={share()}){Icon(Icons.Default.Share,null);Text("Поделиться")};HorizontalDivider(color=Color.DarkGray);Text("Настройки воспроизведения",Modifier.padding(top=24.dp),style=MaterialTheme.typography.titleMedium);TextButton(onClick={sheet=true}){Text("Скорость · ${speed}×")}}
 }}}
 if(sheet)ModalBottomSheet(onDismissRequest={sheet=false},containerColor=Color(0xFF202122),contentColor=Color.White){Column(Modifier.padding(20.dp)){Text("Скорость воспроизведения",style=MaterialTheme.typography.titleLarge);Row(Modifier.horizontalScroll(rememberScrollState())){listOf(.5f,1f,1.25f,1.5f,2f).forEach{rate->TextButton(onClick={runCatching{media?.playbackParams=media!!.playbackParams.setSpeed(rate);speed=rate}.onFailure{error="Эта скорость недоступна"}},enabled=prepared){Text("${rate}×")}}};TextButton(onClick={share()}){Icon(Icons.Default.Share,null);Text("Поделиться")};Spacer(Modifier.height(32.dp))}}
}
