package com.socialnet.mobile

import android.net.Uri
import android.widget.VideoView
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable fun NativeClips(api:SocialnetApi){
 var rows by remember{mutableStateOf<List<JSONObject>>(emptyList())};var cursor by remember{mutableStateOf<String?>(null)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var uploading by remember{mutableStateOf(false)};var comments by remember{mutableStateOf<JSONObject?>(null)};var revision by remember{mutableIntStateOf(0)}
 val scope=rememberCoroutineScope();val context=LocalContext.current
 suspend fun load(reset:Boolean){if(busy)return;busy=true;error="";try{val page=api.request("/clips?limit=10"+if(!reset&&cursor!=null)"&before=$cursor"else "");rows=((if(reset)emptyList()else rows)+page.objectItems()).distinctBy{it.optLong("id")};cursor=if(page.isNull("next_cursor"))null else page.optString("next_cursor")}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 LaunchedEffect(revision){load(true)}
 val clips=rows.flatMap{p->p.objectItems("videos").map{v->p to v}}
 val pager=rememberPagerState(pageCount={clips.size})
 LaunchedEffect(pager.currentPage,clips.size){if(clips.isNotEmpty()&&pager.currentPage>=clips.size-2&&cursor!=null&&!busy)load(false)}
 if(uploading)MediaUploadDialog(api,"clip",onClose={uploading=false},onDone={uploading=false;revision++})
 comments?.let{FeedComments(api,it,onClose={comments=null},onAdded={revision++})}
 Surface(Modifier.fillMaxSize(),color=Color.Black,contentColor=Color.White){Box{
 if(clips.isNotEmpty())VerticalPager(state=pager,modifier=Modifier.fillMaxSize(),key={"${clips[it].first.optLong("id")}:${clips[it].second.optString("id")}"}){index->
 val (post,video)=clips[index];val author=post.optJSONObject("author")?:JSONObject()
 Box(Modifier.fillMaxSize()){
 ClipPlayback(api,video,index==pager.currentPage&&!uploading&&comments==null)
 Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent,Color.Black.copy(alpha=.75f)))).padding(start=16.dp,end=80.dp,top=48.dp,bottom=42.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
 Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp),modifier=Modifier.clickable(enabled=author.optString("username").isNotBlank()){openSection(context,"u/"+Uri.encode(author.optString("username")))}){
 val avatar=author.optString("avatar_url").takeUnless{it.isBlank()||it=="null"}
 if(avatar!=null)RemoteArtwork(api,avatar,Modifier.size(36.dp).clip(CircleShape))else Icon(Icons.Default.AccountCircle,null,Modifier.size(36.dp))
 Text((author.optString("first_name")+" "+author.optString("last_name")).trim(),style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold,maxLines=2)
 }
 if(post.optString("text").isNotBlank())Text(post.optString("text"),maxLines=3,style=MaterialTheme.typography.bodyMedium)
 }
 Column(Modifier.align(Alignment.BottomEnd).padding(end=8.dp,bottom=150.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(4.dp)){
 var pending by remember(post){mutableStateOf(false)}
 fun act(block:suspend()->JSONObject){if(pending)return;pending=true;scope.launch{try{val updated=block();rows=rows.map{if(it.optLong("id")==post.optLong("id"))updated else it}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{pending=false}}}
 IconButton(enabled=!pending,onClick={act{val r=if(post.optBoolean("liked_by_me"))api.update("/posts/${post.optLong("id")}/like",JSONObject(),"DELETE")else api.request("/posts/${post.optLong("id")}/like",JSONObject());JSONObject(post.toString()).put("liked_by_me",r.optBoolean("liked_by_me")).put("likes_count",r.optInt("likes_count"))}}){Icon(if(post.optBoolean("liked_by_me"))Icons.Default.Favorite else Icons.Default.FavoriteBorder,"Нравится",tint=if(post.optBoolean("liked_by_me"))Color(0xFFFF526A)else Color.White)}
 Text(post.optInt("likes_count").toString(),style=MaterialTheme.typography.labelMedium);IconButton(onClick={comments=post}){Icon(Icons.Default.ChatBubbleOutline,"Комментарии")};Text(post.optInt("comments_count").toString(),style=MaterialTheme.typography.labelMedium)
 IconButton(onClick={context.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT,BuildConfig.SERVER_URL.trimEnd('/')+"/p/"+post.optLong("id")),"Поделиться клипом"))}){Icon(Icons.Default.Share,"Поделиться клипом")}
 IconButton(enabled=!pending,onClick={act{val saved=post.optBoolean("bookmarked");api.update("/bookmarks/post/${post.optLong("id")}",JSONObject(),if(saved)"DELETE"else "PUT");JSONObject(post.toString()).put("bookmarked",!saved)}}){Icon(if(post.optBoolean("bookmarked"))Icons.Default.Bookmark else Icons.Default.BookmarkBorder,"Закладка")}
 }
 }
 }
 Row(Modifier.align(Alignment.TopCenter).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha=.65f),Color.Transparent))).padding(horizontal=8.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically){Text("Для вас",Modifier.weight(1f).padding(start=8.dp),style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold);IconButton(onClick={uploading=true}){Icon(Icons.Default.Add,"Добавить клип")};IconButton(enabled=!busy,onClick={revision++}){Icon(Icons.Default.Refresh,"Обновить клипы")}}
 if(busy)LinearProgressIndicator(Modifier.align(Alignment.TopCenter).fillMaxWidth())
 if(error.isNotBlank())Column(Modifier.align(Alignment.Center).background(Color.Black.copy(alpha=.8f)).padding(16.dp)){Text(error);TextButton(onClick={revision++}){Text("Повторить")}}
 if(clips.isEmpty()&&!busy&&error.isBlank())Text("Клипов пока нет. Добавьте первый.",Modifier.align(Alignment.Center).padding(24.dp))
 }}
}
@Composable private fun ClipPlayback(api:SocialnetApi,video:JSONObject,active:Boolean){
 val owner=LocalLifecycleOwner.current;var player by remember{mutableStateOf<VideoView?>(null)};var headers by remember{mutableStateOf<Map<String,String>?>(null)};var error by remember{mutableStateOf("")};var playing by remember{mutableStateOf(false)};var ready by remember{mutableStateOf(false)};var position by remember{mutableIntStateOf(0)};var duration by remember{mutableIntStateOf(0)}
 val activeNow by rememberUpdatedState(active)
 val url=video.optString("mp4_url").takeUnless{it.isBlank()||it=="null"}?:video.optString("hls_url").takeUnless{it.isBlank()||it=="null"}.orEmpty()
 LaunchedEffect(url){try{headers=api.mediaHeaders(url)}catch(e:CancellationException){throw e}catch(e:Exception){error="Клип недоступен"}}
 LaunchedEffect(active){if(!active){player?.pause();playing=false}}
 LaunchedEffect(active,ready){while(active&&ready){position=player?.currentPosition?:0;duration=player?.duration?.coerceAtLeast(0)?:0;delay(350)}}
 DisposableEffect(owner){val observer=LifecycleEventObserver{_,e->if(e==Lifecycle.Event.ON_STOP){player?.pause();playing=false}};owner.lifecycle.addObserver(observer);onDispose{owner.lifecycle.removeObserver(observer);player?.stopPlayback()}}
 Box(Modifier.fillMaxSize().clickable(enabled=ready&&active){if(playing)player?.pause()else player?.start();playing=!playing},contentAlignment=Alignment.Center){
 if(active&&headers!=null)AndroidView(factory={c->VideoView(c).also{v->player=v;ready=false;v.setVideoURI(Uri.parse(BuildConfig.SERVER_URL.trimEnd('/')+api.mediaPath(url)),headers);v.setOnPreparedListener{m->m.isLooping=true;ready=true;if(activeNow){MusicSession.get(c).pause();v.start();playing=true}};v.setOnErrorListener{_,_,_->error="Не удалось воспроизвести клип";true}}},onRelease={it.stopPlayback();player=null;ready=false;playing=false},modifier=Modifier.fillMaxSize())
 else RemoteArtwork(api,video.optString("poster_url"),Modifier.fillMaxSize(),fit=true)
 if(error.isNotBlank())Text(error,Modifier.padding(16.dp))else if(active&&!ready)CircularProgressIndicator(color=Color.White)else if(!playing)Icon(Icons.Default.PlayCircle,"Воспроизвести",Modifier.size(64.dp),tint=Color.White)
 if(active&&ready&&duration>0)Slider(position.toFloat().coerceIn(0f,duration.toFloat()),{position=it.toInt();player?.seekTo(position)},valueRange=0f..duration.toFloat(),modifier=Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(32.dp).padding(horizontal=16.dp),colors=SliderDefaults.colors(thumbColor=Color.White,activeTrackColor=Color.White,inactiveTrackColor=Color.White.copy(alpha=.3f)))
 }
}
