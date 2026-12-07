package com.socialnet.mobile
import android.graphics.BitmapFactory
import android.net.Uri
import android.widget.VideoView
import android.widget.MediaController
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.*
import org.json.JSONObject

private fun JSONObject.rows(key:String)=objectItems(key)
fun feedDate(value:String):String=runCatching{java.time.Instant.parse(value).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("d MMMM, HH:mm",java.util.Locale("ru")))}.getOrDefault(value)
@Composable fun NativeFeed(api:SocialnetApi,clips:Boolean=false,authorId:Long?=null,header:(@Composable ()->Unit)?=null){
 val context=LocalContext.current
 fun open(path:String){openSection(context,path)}
 var posts by remember(clips){mutableStateOf(emptyList<JSONObject>())};var cursor by remember(clips){mutableStateOf<String?>(null)}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var mode by remember{mutableStateOf("subscriptions")};var revision by remember{mutableIntStateOf(0)}
 var dialog by remember{mutableStateOf("")};var comments by remember{mutableStateOf<JSONObject?>(null)}
 val scope=rememberCoroutineScope()
 suspend fun load(reset:Boolean){busy=true;error="";try{val page=api.request((if(authorId!=null)"/users/$authorId/posts?limit=20"else if(clips)"/clips?limit=10"else "/feed?mode=$mode&limit=20")+if(!reset&&cursor!=null)"&before=$cursor"else "");posts=((if(reset)emptyList()else posts)+page.rows("items")).distinctBy{it.optLong("id")};cursor=if(page.isNull("next_cursor"))null else page.optString("next_cursor").ifBlank{null}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 LaunchedEffect(clips,authorId,mode,revision){load(true)}
 LazyColumn(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(8.dp)){
 if(header!=null)item{header()}
 if(!clips&&authorId==null)item{FeedStories(api,revision){revision++}}
 item{Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),verticalAlignment=Alignment.CenterVertically){
 if(!clips&&authorId==null)listOf("subscriptions" to "Подписки","friends" to "Друзья","communities" to "Сообщества","interests" to "По интересам").forEach{(key,label)->FilterChip(mode==key,{mode=key},label={Text(label)},modifier=Modifier.padding(end=6.dp))}
 IconButton(onClick={revision++},enabled=!busy){Icon(Icons.Default.Refresh,"Обновить")}}}
 if(!clips&&authorId==null)item{Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){TextButton(onClick={dialog="post"}){Icon(Icons.Default.Edit,null);Text("Создать запись")};IconButton(onClick={dialog="interests"}){Icon(Icons.Default.Tune,"Настроить ленту и интересы")}}}
 if(!clips&&authorId==null)item(key="test-advertisement"){NativeAdvertisement(api)}
 if(busy)item{LinearProgressIndicator(Modifier.fillMaxWidth())}
 if(error.isNotBlank())item{Text(error,color=MaterialTheme.colorScheme.error)}
 if(posts.isEmpty()&&!busy)item{Text(if(clips)"Клипов пока нет"else "В этой ленте пока нет записей",Modifier.padding(16.dp))}
 items(posts,key={it.optLong("id")}){p->
 var pending by remember(p){mutableStateOf(false)};var menu by remember{mutableStateOf(false)}
 fun mutate(block:suspend()->JSONObject){if(pending)return;pending=true;scope.launch{try{val updated=block();posts=posts.map{if(it.optLong("id")==p.optLong("id"))updated else it}}catch(e:CancellationException){throw e}catch(e:Exception){error=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в аккаунте на сайте socialnet."else e.message.orEmpty()}finally{pending=false}}}
 Surface(color=MaterialTheme.colorScheme.surface){Column{
 val author=p.optJSONObject("author")?:JSONObject();val community=p.optJSONObject("community")
 val name=community?.optString("name")?:"${author.optString("first_name")} ${author.optString("last_name")}"
 Row(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically){
 Row(Modifier.weight(1f).clickable{open(if(community!=null)"c/${community.optString("slug")}"else "u/${author.optString("username")}")},verticalAlignment=Alignment.CenterVertically){if((community?:author).optString("avatar_url").isNotBlank()&&!(community?:author).isNull("avatar_url"))RemoteArtwork(api,(community?:author).optString("avatar_url"),Modifier.size(42.dp).clip(CircleShape))else Icon(Icons.Default.AccountCircle,null,Modifier.size(42.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant);Column(Modifier.padding(start=10.dp)){Text(name,style=MaterialTheme.typography.titleMedium);Text(feedDate(p.optString("created_at")),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}}
 Box{IconButton(onClick={menu=true}){Icon(Icons.Default.MoreVert,"Действия записи")};DropdownMenu(menu,{menu=false}){
 DropdownMenuItem(text={Text("Открыть запись")},onClick={menu=false;open("p/${p.getLong("id")}")})
 DropdownMenuItem(text={Text("Скопировать ссылку")},onClick={menu=false;(context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("Запись",BuildConfig.SERVER_URL.trimEnd('/')+"/p/${p.getLong("id")}"))})
 DropdownMenuItem(text={Text("Поделиться")},onClick={menu=false;context.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT,BuildConfig.SERVER_URL.trimEnd('/')+"/p/${p.getLong("id")}"),"Поделиться"))})
 }}}
 if(p.optString("text").isNotBlank())SafeLinkText(p.optString("text"),Modifier.padding(horizontal=12.dp,vertical=6.dp))
 p.rows("photos").let{photos->photos.forEachIndexed{index,_->NativePhoto(api,photos,index)}};p.rows("videos").forEach{NativeVideo(api,it.optString("mp4_url").ifBlank{it.optString("hls_url")})}
 Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
 IconButton(enabled=!pending,onClick={mutate{val response=if(p.optBoolean("liked_by_me"))api.update("/posts/${p.getLong("id")}/like",JSONObject(),"DELETE")else api.request("/posts/${p.getLong("id")}/like",JSONObject());JSONObject(p.toString()).put("liked_by_me",response.getBoolean("liked_by_me")).put("likes_count",response.getInt("likes_count"))}}){Icon(if(p.optBoolean("liked_by_me"))Icons.Default.Favorite else Icons.Default.FavoriteBorder,"Нравится",tint=if(p.optBoolean("liked_by_me"))Color(0xFFE64646)else MaterialTheme.colorScheme.onSurface)}
 Text("${p.optInt("likes_count")}");IconButton(onClick={comments=p}){Icon(Icons.Default.ChatBubbleOutline,"Комментарии")};Text("${p.optInt("comments_count")}");Spacer(Modifier.weight(1f))
 IconButton(enabled=!pending,onClick={mutate{val saved=p.optBoolean("bookmarked");api.update("/bookmarks/post/${p.getLong("id")}",JSONObject(),if(saved)"DELETE"else "PUT");JSONObject(p.toString()).put("bookmarked",!saved)}}){Icon(if(p.optBoolean("bookmarked"))Icons.Default.Bookmark else Icons.Default.BookmarkBorder,"Закладка")}
 }
 HorizontalDivider(color=MaterialTheme.colorScheme.surfaceVariant)
 }}
 }
 if(cursor!=null&&!busy)item{TextButton(onClick={scope.launch{load(false)}}){Text("Показать ещё")}}
 }
 if(dialog.isNotBlank())FeedEditor(api,dialog,onClose={dialog=""},onSaved={dialog="";revision++})
 comments?.let{FeedComments(api,it,onClose={comments=null},onAdded={revision++})}
}
@Composable private fun NativePhoto(api:SocialnetApi,photos:List<JSONObject>,index:Int){
 val url=photos[index].optString("url")
 var viewing by remember(url){mutableStateOf(false)}
 if(viewing)PhotoViewer(api,photos,index){viewing=false}
 var bitmap by remember(url){mutableStateOf<android.graphics.Bitmap?>(null)}
 var failed by remember(url){mutableStateOf(false)}
 LaunchedEffect(url){try{val bytes=api.download(api.mediaPath(url));bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.size);failed=bitmap==null}catch(e:CancellationException){throw e}catch(e:Exception){failed=true}}
 bitmap?.let{Image(it.asImageBitmap(),"Фото публикации",Modifier.fillMaxWidth().heightIn(max=420.dp).clickable{viewing=true})}
 if(failed)Text("Фото недоступно")
}
@Composable private fun NativeVideo(api:SocialnetApi,url:String){
 var playing by remember(url){mutableStateOf(false)}
 var headers by remember(url){mutableStateOf<Map<String,String>?>(null)}
 var error by remember(url){mutableStateOf("")}
 val scope=rememberCoroutineScope()
 var player by remember{mutableStateOf<VideoView?>(null)}
 val owner=androidx.lifecycle.compose.LocalLifecycleOwner.current
 DisposableEffect(owner){val observer=androidx.lifecycle.LifecycleEventObserver{_,event->if(event==androidx.lifecycle.Lifecycle.Event.ON_STOP)player?.pause()};owner.lifecycle.addObserver(observer);onDispose{owner.lifecycle.removeObserver(observer);player?.stopPlayback()}}
 if(!playing)Button(onClick={scope.launch{try{headers=api.mediaHeaders(url);playing=true}catch(e:Exception){error="Видео недоступно"}}},enabled=url.isNotBlank()){Text("▶ Смотреть видео")}
 if(playing)AndroidView(factory={context->VideoView(context).also{v->player=v;v.setMediaController(MediaController(context));v.setVideoURI(Uri.parse(BuildConfig.SERVER_URL.trimEnd('/')+api.mediaPath(url)),headers);v.setOnPreparedListener{v.start()};v.setOnErrorListener{_,_,_->error="Не удалось воспроизвести видео";true}}},modifier=Modifier.fillMaxWidth().height(360.dp))
 if(error.isNotBlank())Text(error)
}
