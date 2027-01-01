package com.socialnet.mobile
import android.graphics.BitmapFactory
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject

private fun JSONObject.rows(key:String)=objectItems(key)
fun feedDate(value:String):String=runCatching{java.time.Instant.parse(value).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("d MMMM, HH:mm",java.util.Locale.forLanguageTag("ru")))}.getOrDefault(value)
@Composable fun NativeFeed(api:SocialnetApi,clips:Boolean=false,authorId:Long?=null,
 ownWall:Boolean=false,postRequested:Boolean=false,onPostRequestHandled:()->Unit={},
 singlePost:Long?=null,header:(@Composable ()->Unit)?=null){
    if (BuildConfig.DEBUG) MeasurePanel(MeasuredPanel.FEED)
 val context=LocalContext.current
 fun open(path:String){openSection(context,path)}
 var geoOwner by remember(api){mutableLongStateOf(0L)}
 LaunchedEffect(api){geoOwner=runCatching{MobileSync.get(context).withTrails(api){it.owner}}.getOrDefault(0L)}
 var posts by remember(clips,authorId){mutableStateOf(emptyList<JSONObject>())};var cursor by remember(clips,authorId){mutableStateOf<String?>(null)}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var mode by remember{mutableStateOf("subscriptions")};var revision by remember{mutableIntStateOf(0)}
 val home=!clips&&authorId==null&&singlePost==null
 val canPost=singlePost==null&&canCreatePersonalPost(clips,authorId,ownWall)
 var dialog by rememberSaveable(clips,authorId){mutableStateOf("")}
 var repost by remember(clips,authorId){mutableStateOf("")}
 var repostId by remember(clips,authorId){mutableLongStateOf(0L)}
 var published by remember(clips,authorId){mutableStateOf<JSONObject?>(null)}
 LaunchedEffect(postRequested){
  if(postRequested){if(home)dialog="post";onPostRequestHandled()}
 }
 var comments by remember{mutableStateOf<JSONObject?>(null)}
 var likesPost by remember{mutableStateOf<JSONObject?>(null)}
 val scope=rememberCoroutineScope()
 fun recordShare(postId:Long) {
  scope.launch {
   try {
    val count=api.update("/posts/$postId/share",JSONObject()).getInt("shares_count")
    posts=posts.map { row ->
     if(row.optLong("id")==postId) JSONObject(row.toString()).put("shares_count",count) else row
    }
   } catch(e:CancellationException){throw e}
   catch(_:Exception){ /* Link sharing succeeded. A future refresh restores the server count. */ }
  }
 }
 val sharePost=rememberPostShare(::recordShare)
 var loadGeneration by remember{mutableIntStateOf(0)}
 var refreshing by remember{mutableStateOf(false)}
 var lastLoadWasReset by remember{mutableStateOf(true)}
 var loadedSource by remember{mutableStateOf("")}
 var feedMenu by remember{mutableStateOf(false)}
 var hiddenRecommendation by remember{mutableStateOf<JSONObject?>(null)}
 var feedbackBusy by remember{mutableStateOf(false)}
 val listState=rememberLazyListState()
 val visiblePost by remember{derivedStateOf{val layout=listState.layoutInfo;layout.visibleItemsInfo.filter{it.key is Long}.maxByOrNull{(minOf(it.offset+it.size,layout.viewportEndOffset)-maxOf(it.offset,layout.viewportStartOffset)).coerceAtLeast(0)}?.key as? Long}}
 val limited=limitAutoplay()
 var selectedVideo by remember(limited){mutableStateOf<String?>(null)}
 LaunchedEffect(visiblePost){selectedVideo=null}
 val lifecycle=androidx.lifecycle.compose.LocalLifecycleOwner.current
 LaunchedEffect(visiblePost,mode,lifecycle){
  if(mode=="recommendations"&&visiblePost!=null){
   delay(1500)
   if(lifecycle.lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED))try{api.request("/posts/$visiblePost/view",JSONObject())}catch(e:CancellationException){throw e}catch(_:Exception){}
  }
 }
 suspend fun load(reset:Boolean,forceOnline:Boolean=false){
  val generation=if(reset)++loadGeneration else loadGeneration
  busy=true;refreshing=reset;lastLoadWasReset=reset;error=""
  val source="$clips:$authorId:$mode:$singlePost"
  if(reset&&source!=loadedSource){posts=emptyList();cursor=null;loadedSource=source}
  // A late or cached first page must not displace the post just accepted by the server.
  val accepted=published.takeIf{reset&&mode=="subscriptions"}
  if(accepted!=null)posts=prependPublished(accepted,posts){it.optLong("id")}
  try{
   if (singlePost != null) {
    val post=api.request("/posts/$singlePost",allowOffline=false)
    if (generation==loadGeneration) {
     posts=listOf(post)
     cursor=null
    }
    return
   }
   val page=api.request((if(authorId!=null)"/users/$authorId/posts?limit=20"else if(clips)"/clips?limit=10"else "/feed?mode=$mode&limit=20")+if(!reset&&cursor!=null)"&before=$cursor"else "",allowOffline=!forceOnline&&accepted==null)
   if(generation==loadGeneration){
    val rows=((if(reset)emptyList()else posts)+page.rows("items")).distinctBy{it.optLong("id")}
    posts=if(accepted!=null)prependPublished(accepted,rows){it.optLong("id")} else rows
    cursor=page.pageCursor()
   }
  }catch(e:CancellationException){throw e}catch(e:Exception){if(generation==loadGeneration)error=mobileOperationError(e)}finally{if(generation==loadGeneration){busy=false;refreshing=false;if(reset)published=null}}
 }
 LaunchedEffect(clips,authorId,mode,revision,singlePost){load(true)}
 SocialRefreshBox(refreshing=refreshing,onRefresh={if(!busy)scope.launch{load(true,true)}},modifier=Modifier.fillMaxSize()){
 LazyColumn(Modifier.fillMaxSize(),state=listState,verticalArrangement=Arrangement.spacedBy(8.dp)){
 if(header!=null)item{header()}
 if(home){
  item{
   val modes=listOf("subscriptions","recommendations","friends","communities","interests")
   SocialTabs(listOf("Подписки","Рекомендации","Друзья","Сообщества","По интересам"),modes.indexOf(mode)){mode=modes[it]}
  }
  if(mode=="recommendations")item{
   Text("Для вас · по интересам и реакциям",Modifier.padding(horizontal=16.dp,vertical=6.dp),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
  }
  item{FeedStories(api,revision){revision++}}
 }
 if(canPost)item(key="create-personal-post"){
   Row(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=4.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
    FilledTonalButton(onClick={dialog="post"},modifier=Modifier.weight(1f).heightIn(min=48.dp)){
     Icon(Icons.Outlined.Edit,null,Modifier.size(20.dp))
     Spacer(Modifier.width(8.dp))
     Text("Создать пост")
    }
    if(home)Box{
     IconButton(onClick={feedMenu=true}){Icon(Icons.Outlined.Tune,"Настройки ленты")}
     SocialDropdownMenu(feedMenu,{feedMenu=false}){
      SocialDropdownMenuItem(text={Text("Лента и интересы")},leadingIcon={Icon(Icons.Outlined.Tune,null)},onClick={feedMenu=false;dialog="interests"})
      SocialDropdownMenuItem(text={Text("Обновить")},leadingIcon={Icon(Icons.Outlined.Refresh,null)},enabled=!busy,onClick={feedMenu=false;scope.launch{load(true,true)}})
     }
    }
   }
  }
 if(mode=="recommendations"&&hiddenRecommendation!=null)item(key="recommendation-feedback"){
  Row(Modifier.fillMaxWidth().padding(horizontal=16.dp),verticalAlignment=Alignment.CenterVertically){
   Text("Запись скрыта из рекомендаций",Modifier.weight(1f),style=MaterialTheme.typography.bodySmall)
   TextButton(enabled=!feedbackBusy&&!busy,onClick={val previous=hiddenRecommendation?:return@TextButton;feedbackBusy=true;scope.launch{try{api.update("/posts/${previous.getLong("id")}/recommendation-hide",JSONObject(),"DELETE");hiddenRecommendation=null;load(true,true)}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{feedbackBusy=false}}}){Text("Отменить")}
  }
 }
 if(home)item(key="test-advertisement"){NativeAdvertisement(api)}
 if(busy&&!refreshing)item{LinearProgressIndicator(Modifier.fillMaxWidth())}
 if(error.isNotBlank())item{Column(Modifier.padding(16.dp)){
  Text(error,color=MaterialTheme.colorScheme.error)
  TextButton(onClick={scope.launch{load(lastLoadWasReset,true)}},enabled=!busy){Text("Повторить загрузку")}
 }}
 if(posts.isEmpty()&&!busy&&error.isBlank())item{Text(if(clips)"Клипов пока нет"else "В этой ленте пока нет записей",Modifier.padding(16.dp))}
 items(posts,key={it.optLong("id")}){p->
 var pending by remember(p){mutableStateOf(false)};var menu by remember{mutableStateOf(false)}
 fun mutate(block:suspend()->JSONObject){if(pending)return;pending=true;scope.launch{try{val updated=block();posts=posts.map{if(it.optLong("id")==p.optLong("id"))updated.put("shares_count",it.optInt("shares_count")) else it}}catch(e:CancellationException){throw e}catch(e:Exception){error=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в аккаунте на сайте socialnet."else e.message.orEmpty()}finally{pending=false}}}
 Surface(modifier = Modifier.fillMaxWidth().animateItem(placementSpec = null, fadeOutSpec = null),
     color=MaterialTheme.colorScheme.surface){Column{
 val id=p.getLong("id")
 val author=p.optJSONObject("author")?:JSONObject();val community=p.optJSONObject("community")
 var locationDialog by remember(id){mutableStateOf(false)}
 if(locationDialog)AtlasEditLocation(api,p,false,{locationDialog=false}){updated->
  posts=posts.map{if(it.optLong("id")==id)updated else it}
 }
 val name=community?.optString("name")?:"${author.optString("first_name")} ${author.optString("last_name")}"
 Row(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=12.dp),verticalAlignment=Alignment.CenterVertically){
 Row(Modifier.weight(1f).clickable{open(if(community!=null)"c/${community.optString("slug")}"else "u/${author.optString("username")}")},verticalAlignment=Alignment.CenterVertically){if((community?:author).optString("avatar_url").isNotBlank()&&!(community?:author).isNull("avatar_url"))RemoteArtwork(api,(community?:author).optString("avatar_url"),Modifier.size(42.dp).clip(CircleShape))else Icon(Icons.Outlined.AccountCircle,null,Modifier.size(42.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant);Column(Modifier.weight(1f).padding(start=10.dp)){Text(name,style=MaterialTheme.typography.titleMedium,maxLines=1,overflow=TextOverflow.Ellipsis);Text(feedDate(p.optString("created_at")),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}}
 IconButton(enabled=!pending,onClick={mutate{val saved=p.optBoolean("bookmarked");api.update("/bookmarks/post/${p.getLong("id")}",JSONObject(),if(saved)"DELETE"else "PUT");JSONObject(p.toString()).put("bookmarked",!saved)}}){Icon(if(p.optBoolean("bookmarked"))Icons.Outlined.Bookmark else Icons.Outlined.BookmarkBorder,stringResource(R.string.post_row_bookmark))}
 Box{IconButton(onClick={menu=true}){Icon(Icons.Outlined.MoreHoriz,"Действия записи")};SocialDropdownMenu(menu,{menu=false}){
 if(mode=="recommendations")SocialDropdownMenuItem(text={Text("Не интересно")},leadingIcon={Icon(Icons.Outlined.NotInterested,null)},enabled=!pending&&!feedbackBusy,onClick={
  menu=false;feedbackBusy=true;scope.launch{try{api.update("/posts/${p.getLong("id")}/recommendation-hide",JSONObject());posts=posts.filter{it.optLong("id")!=p.optLong("id")};hiddenRecommendation=p}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{feedbackBusy=false}}
 })
 if(geoOwner>0 && author.optLong("id")==geoOwner && community==null)
  SocialDropdownMenuItem(text={Text("Место на карте")},onClick={menu=false;locationDialog=true})
 if(singlePost==null) SocialDropdownMenuItem(text={Text(stringResource(R.string.post_row_open))},onClick={menu=false;open("p/$id")})
 SocialDropdownMenuItem(text={Text(stringResource(R.string.post_row_copy))},onClick={
  menu=false
  context.getSystemService(android.content.ClipboardManager::class.java)
   .setPrimaryClip(android.content.ClipData.newPlainText("SocialNet",postLink(id)))
  recordShare(id)
 })
 if(canPost&&community==null&&p.optString("audience")=="everyone")SocialDropdownMenuItem(
  text={Text("Поделиться у себя")},onClick={
   menu=false;repost="Автор · $name\n${postLink(id)}";repostId=id;dialog="post"
  })
 SocialDropdownMenuItem(text={Text(stringResource(R.string.post_row_share))},onClick={menu=false;sharePost(id)})
 }}}
 if(mode=="recommendations"&&p.optString("recommendation_reason").isNotBlank())Text(p.getString("recommendation_reason"),Modifier.padding(horizontal=16.dp),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.primary)
 if(p.optString("text").isNotBlank())SafeLinkText(p.optString("text"),Modifier.padding(horizontal=16.dp,vertical=8.dp))
 p.optJSONObject("location")?.let { loc -> loc.atlasPoint()?.let { pt ->
  TextButton({open(pt.atlasUrl())}){Text("На карте · "+loc.optString("name").ifBlank{pt.label})}
 }}
 p.rows("routes").forEach{route->
  videoKey(route.optString("id"))?.let{rid->
   TextButton({open("routes/"+rid)}){Text(route.optString("title")+" · "+route.optInt("distance_m")+" м →")}
  }
 }
 val photos=p.rows("photos")
 val videos=p.rows("videos")
 val videoCard:@Composable (Int, JSONObject, Boolean)->Unit={index,video,settled->
  val key="${p.optLong("id")}:$index"
  if(limited && selectedVideo!=key) {
   Box(Modifier.padding(horizontal=8.dp).fillMaxWidth().aspectRatio(16f/9f),contentAlignment=Alignment.Center) {
    RemoteArtwork(api,video.optString("poster_url"),Modifier.fillMaxSize(),fit=true)
    Button(onClick={selectedVideo=key}) { Text("Загрузить видео") }
   }
  } else FeedVideoCard(api,video,active=settled&&likesPost==null&&comments==null&&dialog.isEmpty()&&(if(selectedVideo!=null&&limited)selectedVideo==key else visiblePost==id||selectedVideo==key),onActivate={selectedVideo=key})
 }
 when {
  photos.size+videos.size>1 -> FeedCarousel(api,photos,videos,videoCard)
  photos.isNotEmpty() -> NativePhoto(api,photos,0)
  videos.isNotEmpty() -> videoCard(0,videos.first(),true)
 }
 FeedPostAttachments(api,p){poll->
  posts=posts.map{row->if(row.optLong("id")==id)JSONObject(row.toString()).put("poll",poll) else row}
 }
 PostActions(
  date=p.optString("created_at"),liked=p.optBoolean("liked_by_me"),likes=p.optInt("likes_count"),
  comments=p.optInt("comments_count"),shares=p.optInt("shares_count"),pending=pending,
  onLike={
   if(p.optBoolean("liked_by_me")) likesPost=p else mutate {
    val response=api.request("/posts/$id/like",JSONObject())
    JSONObject(p.toString()).put("liked_by_me",response.getBoolean("liked_by_me")).put("likes_count",response.getInt("likes_count"))
   }
  },
  onLikes={likesPost=p},onComments={comments=p},onShare={sharePost(id)},onOpen={if(singlePost!=null)comments=p else open("p/$id")}
 )
 HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant.copy(alpha=.5f))
 }}
 }
 if(cursor!=null&&!busy&&error.isBlank())item{TextButton(onClick={scope.launch{load(false)}}){Text("Показать ещё")}}
 }
 }
 if(dialog=="interests")FeedPreferencesEditor(api,onClose={dialog=""},onSaved={dialog="";hiddenRecommendation=null;revision++})
 if(canPost&&dialog=="post")PostComposer(api,source=repost,onClose={dialog="";repost="";repostId=0L}){post->
  if(repostId>0L&&repost.isNotBlank()&&post.optString("text").endsWith(repost))recordShare(repostId)
  repost="";repostId=0L
  if(post.has("publish_at")){
   dialog=""
   android.widget.Toast.makeText(context,"Запись запланирована · ${feedDate(post.getString("publish_at"))}",android.widget.Toast.LENGTH_LONG).show()
   return@PostComposer
  }
  // Invalidate older in-flight requests, including pagination from a different tab.
  loadGeneration++
  dialog=""
  published=post
  mode="subscriptions"
  hiddenRecommendation=null
  revision++
  scope.launch{listState.scrollToItem(0)}
  android.widget.Toast.makeText(context,"Пост опубликован",android.widget.Toast.LENGTH_SHORT).show()
 }
 comments?.let{FeedComments(api,it,onClose={comments=null},onAdded={revision++})}
 likesPost?.let{PostLikesSheet(api,it,onClose={likesPost=null},onChanged={updated->posts=posts.map{p->if(p.optLong("id")==updated.optLong("id"))updated.put("shares_count",p.optInt("shares_count")) else p}})}
}
// Keep the full width of panoramas. Extremely tall images fit inside a bounded feed cell.
internal fun feedPhotoRatio(width:Int, height:Int):Float =
 (width.coerceAtLeast(1).toFloat() / height.coerceAtLeast(1)).coerceAtLeast(.6f)

@Composable private fun NativePhoto(api:SocialnetApi,photos:List<JSONObject>,index:Int){
 val url=photos[index].optString("url")
 var viewing by remember(url){mutableStateOf(false)}
 if(viewing)PhotoViewer(api,photos,index){viewing=false}
 var bitmap by remember(url){mutableStateOf<android.graphics.Bitmap?>(null)}
 var failed by remember(url){mutableStateOf(false)}
 LaunchedEffect(url){try{val bytes=api.download(api.mediaPath(url));bitmap=withContext(Dispatchers.Default){BitmapFactory.decodeByteArray(bytes,0,bytes.size)};failed=bitmap==null}catch(e:CancellationException){throw e}catch(e:Exception){failed=true}}
 bitmap?.let { photo ->
  Image(photo.asImageBitmap(), "Фото публикации",
   Modifier.fillMaxWidth().aspectRatio(feedPhotoRatio(photo.width, photo.height)).clickable { viewing=true },
   contentScale=ContentScale.Fit)
 }
 if(failed)Text("Фото недоступно",Modifier.padding(16.dp),color=MaterialTheme.colorScheme.onSurfaceVariant)
 if(bitmap==null&&!failed)Box(Modifier.fillMaxWidth().aspectRatio(1.4f).background(MaterialTheme.colorScheme.surfaceContainerLow),contentAlignment=Alignment.Center){CircularProgressIndicator(Modifier.size(28.dp),strokeWidth=2.dp)}
}
