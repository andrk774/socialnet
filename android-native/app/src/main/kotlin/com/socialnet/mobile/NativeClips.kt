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

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun NativeClips(api:SocialnetApi){
 var rows by remember{mutableStateOf<List<JSONObject>>(emptyList())};var cursor by remember{mutableStateOf<String?>(null)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var uploading by remember{mutableStateOf(false)};var comments by remember{mutableStateOf<JSONObject?>(null)};var revision by remember{mutableIntStateOf(0)}
 val scope=rememberCoroutineScope();val context=LocalContext.current
 var muted by remember{mutableStateOf(false)}
 var likesPost by remember{mutableStateOf<JSONObject?>(null)}
 var mode by remember{mutableStateOf("all")};var query by remember{mutableStateOf("")};var searchOpen by remember{mutableStateOf(false)};var searchDraft by remember{mutableStateOf("")};var generation by remember{mutableIntStateOf(0)}
 var me by remember{mutableStateOf<JSONObject?>(null)}
 LaunchedEffect(api){try{me=api.request("/users/me")}catch(e:CancellationException){throw e}catch(_:Exception){}}
 suspend fun load(reset:Boolean){
  if(busy&&!reset)return
  val requestGeneration=if(reset)++generation else generation
  busy=true;error="";if(reset){rows=emptyList();cursor=null}
  try{
   val rank=if(mode=="all" && query.isEmpty()) "&rank=watch" else ""
   val page=api.request("/clips?limit=10&mode=$mode$rank&q=${Uri.encode(query)}"+if(!reset&&cursor!=null)"&before=$cursor"else "")
   if(generation==requestGeneration){rows=((if(reset)emptyList()else rows)+page.objectItems()).distinctBy{it.optLong("id")};cursor=page.pageCursor()}
  }catch(e:CancellationException){throw e}catch(e:Exception){if(generation==requestGeneration)error=mobileOperationError(e)}finally{if(generation==requestGeneration)busy=false}
 }
 LaunchedEffect(mode,query,revision){load(true)}
 val clips=rows.flatMap{p->p.objectItems("videos").map{v->p to v}}
 val limited=limitAutoplay()
 val pager=rememberPagerState(pageCount={clips.size})
 LaunchedEffect(pager){snapshotFlow{Triple(pager.settledPage,pager.pageCount,busy to cursor)}.collect{(page,count,state)->if(count>0&&page>=count-2&&!state.first&&state.second!=null)load(false)}}
 if(uploading)MediaUploadDialog(api,"clip",onClose={uploading=false},onDone={uploading=false;revision++})
 comments?.let{FeedComments(api,it,onClose={comments=null},onAdded={revision++})}
 likesPost?.let{PostLikesSheet(api,it,onClose={likesPost=null},onChanged={updated->rows=rows.map{p->if(p.optLong("id")==updated.optLong("id"))updated else p}})}
 if(searchOpen)ModalBottomSheet(onDismissRequest={searchOpen=false}){Column(Modifier.fillMaxWidth().padding(horizontal=20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
  Text("Поиск клипов",style=MaterialTheme.typography.titleLarge)
  SocialTextField(value=searchDraft,onValueChange={searchDraft=it.take(64)},singleLine=true,label={Text("Название или описание")},leadingIcon={Icon(Icons.Default.Search,null)},modifier=Modifier.fillMaxWidth())
  Button(onClick={query=searchDraft.trim();searchOpen=false},modifier=Modifier.fillMaxWidth()){Text("Найти")}
  if(query.isNotBlank())TextButton(onClick={query="";searchDraft="";searchOpen=false}){Text("Сбросить поиск")}
  Spacer(Modifier.height(20.dp))
 }}
 Surface(Modifier.fillMaxSize(),color=Color.Black,contentColor=Color.White){Box{
 if(clips.isNotEmpty())VerticalPager(state=pager,modifier=Modifier.fillMaxSize(),key={"${clips[it].first.optLong("id")}:${clips[it].second.optString("id")}"}){index->
 val (post,video)=clips[index];val author=post.optJSONObject("author")?:JSONObject()
 Box(Modifier.fillMaxSize()){
 var allowed by remember(limited,pager.settledPage){mutableStateOf(false)}
 if(limited&&!allowed){
  RemoteArtwork(api,video.optString("poster_url"),Modifier.fillMaxSize())
  Button(modifier=Modifier.align(Alignment.Center),onClick={allowed=true}){Text("Загрузить клип")}
 }else ClipPlayback(api,video,post.optLong("id"),index==pager.settledPage&&!uploading&&comments==null&&likesPost==null&&!searchOpen,muted=muted,onMute={muted=!muted})
 Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(bottom=36.dp).background(Brush.verticalGradient(listOf(Color.Transparent,Color.Black.copy(alpha=.75f)))).padding(start=16.dp,end=80.dp,top=48.dp,bottom=6.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
 Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp),modifier=Modifier.clickable(enabled=author.optString("username").isNotBlank()){openSection(context,"u/"+Uri.encode(author.optString("username")))}){
 val avatar=author.optString("avatar_url").takeUnless{it.isBlank()||it=="null"}
 if(avatar!=null)RemoteArtwork(api,avatar,Modifier.size(36.dp).clip(CircleShape))else Icon(Icons.Default.AccountCircle,null,Modifier.size(36.dp))
 Text((author.optString("first_name")+" "+author.optString("last_name")).trim(),style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold,maxLines=2)
 }
 if(post.optString("text").isNotBlank())Text(post.optString("text"),maxLines=3,overflow=androidx.compose.ui.text.style.TextOverflow.Ellipsis,style=MaterialTheme.typography.bodyMedium)
 }
 Column(Modifier.align(Alignment.BottomEnd).padding(end=8.dp,bottom=150.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(4.dp)){
 var pending by remember(post){mutableStateOf(false)}
 fun act(block:suspend()->JSONObject){if(pending)return;pending=true;scope.launch{try{val updated=block();rows=rows.map{if(it.optLong("id")==post.optLong("id"))updated else it}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{pending=false}}}
 IconButton(enabled=!pending,onClick={if(post.optBoolean("liked_by_me"))likesPost=post else act{val r=api.request("/posts/${post.optLong("id")}/like",JSONObject());JSONObject(post.toString()).put("liked_by_me",r.optBoolean("liked_by_me")).put("likes_count",r.optInt("likes_count"))}}){Icon(if(post.optBoolean("liked_by_me"))Icons.Default.Favorite else Icons.Default.FavoriteBorder,if(post.optBoolean("liked_by_me"))"Кому понравилось"else "Нравится",tint=if(post.optBoolean("liked_by_me"))Color(0xFFFF526A)else Color.White)}
 Text(post.optInt("likes_count").toString(),Modifier.clickable{likesPost=post}.padding(horizontal=12.dp,vertical=4.dp),style=MaterialTheme.typography.labelMedium);IconButton(onClick={comments=post}){Icon(Icons.Default.ChatBubbleOutline,"Комментарии")};Text(post.optInt("comments_count").toString(),style=MaterialTheme.typography.labelMedium)
 IconButton(onClick={context.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT,BuildConfig.SERVER_URL.trimEnd('/')+"/p/"+post.optLong("id")),"Поделиться клипом"))}){Icon(Icons.Default.Share,"Поделиться клипом")}
 IconButton(enabled=!pending,onClick={act{val saved=post.optBoolean("bookmarked");api.update("/bookmarks/post/${post.optLong("id")}",JSONObject(),if(saved)"DELETE"else "PUT");JSONObject(post.toString()).put("bookmarked",!saved)}}){Icon(if(post.optBoolean("bookmarked"))Icons.Default.Bookmark else Icons.Default.BookmarkBorder,"Закладка")}
 }
 }
 }
 Row(Modifier.align(Alignment.TopCenter).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha=.65f),Color.Transparent))).padding(horizontal=8.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically){
  IconButton(onClick={me?.optString("username")?.takeIf{it.isNotBlank()}?.let{openSection(context,"u/"+Uri.encode(it))}},enabled=me!=null){
   val avatar=me?.optString("avatar_url")?.takeUnless{it.isBlank()||it=="null"}
   if(avatar!=null)RemoteArtwork(api,avatar,Modifier.size(32.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(10.dp)))else Icon(Icons.Default.AccountCircle,"Мой профиль",Modifier.size(32.dp))
  }
  Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()),verticalAlignment=Alignment.CenterVertically){
   listOf("all" to "Для вас","subscriptions" to "Подписки").forEach{(key,label)->Text(label,Modifier.clickable{mode=key}.padding(horizontal=8.dp,vertical=12.dp),style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold,color=Color.White.copy(alpha=if(mode==key)1f else .55f),maxLines=1)}
  }
  IconButton(onClick={uploading=true}){Icon(Icons.Default.Add,"Добавить клип",Modifier.size(28.dp))}
  IconButton(onClick={searchDraft=query;searchOpen=true}){Icon(Icons.Default.Search,"Поиск клипов",Modifier.size(26.dp))}
 }
 if(busy)LinearProgressIndicator(Modifier.align(Alignment.TopCenter).fillMaxWidth())
 if(error.isNotBlank())Column(Modifier.align(Alignment.Center).background(Color.Black.copy(alpha=.8f)).padding(16.dp)){Text(error);TextButton(onClick={revision++}){Text("Повторить")}}
 if(clips.isEmpty()&&!busy&&error.isBlank())Column(Modifier.align(Alignment.Center).padding(24.dp),horizontalAlignment=Alignment.CenterHorizontally){Text(if(query.isNotBlank())"Клипы не найдены"else if(mode=="subscriptions")"В подписках пока нет клипов"else "Клипов пока нет. Добавьте первый.");TextButton(onClick={revision++}){Text("Обновить",color=Color.White)}}
 }}
}
