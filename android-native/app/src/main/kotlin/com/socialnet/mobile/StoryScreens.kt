package com.socialnet.mobile

import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable private fun StoryWindow(onClose:()->Unit,content:@Composable ()->Unit){
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
 MaterialTheme(colorScheme=darkColorScheme(primary=Color(0xFF71AAEB))){Surface(Modifier.fillMaxSize(),color=Color(0xFF0C111B),contentColor=Color.White){Box(Modifier.fillMaxSize().systemBarsPadding()){content()}}}
 }
}

@Composable fun StorySettings(api:SocialnetApi,onClose:()->Unit){
 var audience by remember{mutableStateOf("")};var busy by remember{mutableStateOf(true)};var error by remember{mutableStateOf("")};val scope=rememberCoroutineScope()
 LaunchedEffect(Unit){try{audience=api.request("/stories/preferences").getString("audience")}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 StoryWindow(onClose){Column(Modifier.fillMaxSize().padding(16.dp).verticalScroll(rememberScrollState())){
 Row(verticalAlignment=Alignment.CenterVertically){Text("Настройки историй",style=MaterialTheme.typography.headlineSmall)}
 Text("ПРИВАТНОСТЬ",Modifier.padding(top=24.dp,bottom=12.dp),color=Color.Gray)
 Text("Кто видит мои истории",style=MaterialTheme.typography.titleLarge)
 Text("Применяется к новым и уже опубликованным историям. Ограничения профиля также учитываются.",Modifier.padding(vertical=12.dp),color=Color.LightGray)
 listOf("everyone" to "Все","friends" to "Друзья","only_me" to "Только я").forEach{(value,label)->Row(Modifier.fillMaxWidth().clickable(enabled=!busy&&audience.isNotBlank()){audience=value},verticalAlignment=Alignment.CenterVertically){RadioButton(audience==value,{audience=value},enabled=!busy&&audience.isNotBlank());Text(label)}}
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 Button(enabled=!busy&&audience.isNotBlank(),onClick={scope.launch{busy=true;error="";try{api.update("/stories/preferences",JSONObject().put("audience",audience));onClose()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}},modifier=Modifier.fillMaxWidth()){Text("Сохранить")}
 Text("Если фото отдельно опубликовано в открытой записи или установлено в профиль, оно остаётся доступным там.",Modifier.padding(top=16.dp),style=MaterialTheme.typography.bodySmall,color=Color.Gray)
 }}
}

@Composable fun StoryComposer(api:SocialnetApi,onClose:()->Unit,onSaved:()->Unit){
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 var movie by rememberVideoDraft()
 var options by remember(api) { mutableStateOf<List<String>?>(null) }
 var music by remember(api) { mutableStateOf<DraftMedia?>(null) }
 LaunchedEffect(movie != null) { if (movie != null) music = null }
 var photo by remember{mutableStateOf<android.net.Uri?>(null)};var source by remember{mutableStateOf<android.net.Uri?>(null)};var effects by remember{mutableStateOf(false)};var camera by remember{mutableStateOf(false)}
 var caption by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var settings by remember{mutableStateOf(false)};var ideas by remember{mutableStateOf(false)};var mediaId by remember{mutableStateOf<String?>(null)}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){if(it!=null){source=it;camera=false;effects=true}}
 val videoPicker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { selected ->
  if(selected!=null) scope.launch {
   busy=true
   error=""
   try {
    movie=CameraVideoDraft(copyUploadSource(context,selected,true,".mp4"))
    photo=null;mediaId=null
   } catch(e:CancellationException){throw e}
   catch(e:Exception){error=mobileOperationError(e)}
   finally{busy=false}
  }
 }
 if(effects){
  StoryEffectsEditor(source,camera,onClose={effects=false},onReady={movie=null;photo=it;mediaId=null;effects=false;error=""},
  onVideo={movie=CameraVideoDraft(it);photo=null;mediaId=null;effects=false;error=""})
  return
 }
 StoryWindow({if(!busy)onClose()}){Column(Modifier.fillMaxSize().imePadding()){
 Row(Modifier.fillMaxWidth().padding(8.dp),verticalAlignment=Alignment.CenterVertically){IconButton(enabled=!busy,onClick=onClose){Icon(Icons.Default.Close,"Закрыть")};Column(Modifier.weight(1f).padding(start=8.dp)){Text("Ваша история",style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold);Text("Поделитесь моментом",style=MaterialTheme.typography.labelMedium,color=Color(0xFF9CAAC0))};IconButton(enabled=!busy,onClick={settings=true}){Icon(Icons.Default.Settings,"Настройки историй")}}
 Row(Modifier.fillMaxWidth().padding(horizontal=16.dp).padding(bottom=8.dp).clip(RoundedCornerShape(18.dp)).background(Color(0xFF172131)).padding(4.dp),horizontalArrangement=Arrangement.spacedBy(4.dp)){
 listOf(false to "Галерея",true to "Идеи").forEach{(tab,label)->
 Surface(onClick={ideas=tab},enabled=!busy,shape=RoundedCornerShape(14.dp),color=if(ideas==tab)Color(0xFF2A466A)else Color.Transparent,contentColor=if(ideas==tab)Color.White else Color(0xFFADBBD0),modifier=Modifier.weight(1f)){
 Row(Modifier.padding(horizontal=12.dp,vertical=12.dp),horizontalArrangement=Arrangement.Center,verticalAlignment=Alignment.CenterVertically){Icon(if(tab)Icons.Default.AutoAwesome else Icons.Default.PhotoLibrary,null,Modifier.size(20.dp));Spacer(Modifier.width(8.dp));Text(label,fontWeight=FontWeight.SemiBold)}
 }
 }
 }
 key(ideas){
 Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
 if(ideas){StoryIdeas(enabled=!busy,onChoose={title->if(caption.isBlank())caption=title;ideas=false})}else{
 if(photo==null&&movie==null)Box(Modifier.fillMaxWidth().heightIn(min=180.dp).clip(RoundedCornerShape(28.dp)).background(Brush.linearGradient(listOf(Color(0xFF153E66),Color(0xFF29335D),Color(0xFF442D58)))),contentAlignment=Alignment.Center){
 Column(Modifier.padding(12.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(10.dp)){
 Surface(shape=RoundedCornerShape(20.dp),color=Color.White.copy(alpha=.12f),contentColor=Color.White){Icon(Icons.Default.AutoAwesome,null,Modifier.padding(16.dp).size(32.dp))}
 Text("Момент, которым хочется поделиться",style=MaterialTheme.typography.titleSmall,color=Color.White)
 Text("Фото · видео · маски",style=MaterialTheme.typography.bodySmall,color=Color.White.copy(alpha=.72f))
 }}
 Row(horizontalArrangement=Arrangement.spacedBy(12.dp)){
 OutlinedButton(enabled=!busy,onClick={source=null;camera=true;effects=true},shape=RoundedCornerShape(22.dp),colors=ButtonDefaults.outlinedButtonColors(containerColor=Color(0xFF17263A),contentColor=Color(0xFF9CCAFF)),border=BorderStroke(1.dp,Color(0xFF2A4463)),modifier=Modifier.weight(1f).heightIn(min=88.dp)){Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){Icon(Icons.Default.CameraAlt,null,Modifier.size(28.dp));Text("Камера")}}
 OutlinedButton(enabled=!busy,onClick={picker.launch("image/*")},shape=RoundedCornerShape(22.dp),colors=ButtonDefaults.outlinedButtonColors(containerColor=Color(0xFF242039),contentColor=Color(0xFFC8B7F4)),border=BorderStroke(1.dp,Color(0xFF403653)),modifier=Modifier.weight(1f).heightIn(min=88.dp)){Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){Icon(Icons.Default.PhotoLibrary,null,Modifier.size(28.dp));Text("Из галереи")}}
 }
 OutlinedButton(enabled=!busy,onClick={videoPicker.launch(arrayOf("video/mp4"))}){Text("Видео из галереи · MP4")}
 movie?.let{ draft ->
  VideoDraftPanel(draft,true,busy){movie=null;error=""}
  if(draft.phase.isEmpty()) ClipTrim(draft.file,{busy=it}) { file -> movie=CameraVideoDraft(file);error="" }
 }
 photo?.let{uri->AndroidView(factory={android.widget.ImageView(it).apply{scaleType=android.widget.ImageView.ScaleType.FIT_CENTER}},update={it.setImageURI(uri)},modifier=Modifier.fillMaxWidth().height(300.dp).clip(RoundedCornerShape(20.dp)));TextButton(enabled=!busy,onClick={source=uri;camera=false;effects=true}){Text("Маски, рамка и наклейки")}}
 if (photo != null && movie == null) StoryTrackPicker(api, music, !busy) { music = it }
 SocialTextField(caption,{if (it.postLength() <= 200) caption=it},enabled=!busy,label={Text(if (options == null) "Добавьте пару слов" else "Вопрос опроса")},shape=RoundedCornerShape(18.dp),colors=OutlinedTextFieldDefaults.colors(unfocusedContainerColor=Color(0xFF151D2B),unfocusedBorderColor=Color(0xFF344052)),supportingText={Text("${caption.postLength()} / 200")},modifier=Modifier.fillMaxWidth())
 StoryPollEditor(options, !busy) { options = it; error = "" }
 Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){Icon(Icons.Default.Schedule,null,Modifier.size(16.dp),tint=Color(0xFF9CAAC0));Text("Будет доступна 24 часа",style=MaterialTheme.typography.bodySmall,color=Color(0xFF9CAAC0))}
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 }
 }
 }
 if(!ideas)Button(enabled=(photo!=null||movie?.accepted==true)&&!busy,onClick={scope.launch{busy=true;error="";try{
 val clip=movie
 val fields = storyFields(caption, options, music, video = clip != null)
 if(clip!=null){
  val id=clip.readyId(api)
  api.request("/stories",fields.put("video_id",id))
 }else{
 if(mediaId==null){val uri=photo!!;val bytes=withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)?.use{input->val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);while(true){ensureActive();val n=input.read(buffer);if(n<0)break;require(out.size()+n<=10*1024*1024){"Фото должно быть не больше 10 МБ"};out.write(buffer,0,n)};out.toByteArray()}?:error("Фото недоступно")};mediaId=api.upload("/media","story.jpg",context.contentResolver.getType(uri)?:"image/jpeg",bytes).getString("id")}
 api.request("/stories",fields.put("photo_id",mediaId))
 }
 onSaved()
 }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}},shape=RoundedCornerShape(18.dp),colors=ButtonDefaults.buttonColors(containerColor=Color(0xFF2787F5),contentColor=Color.White),modifier=Modifier.fillMaxWidth().padding(16.dp).heightIn(min=54.dp)){Text(if(busy)"Публикация…"else "Опубликовать историю",fontWeight=FontWeight.SemiBold)}
 }}
 if(settings)StorySettings(api){settings=false}

}

@Composable fun StoryViewer(api:SocialnetApi,group:JSONObject,onClose:()->Unit){
 val stories=remember(group){group.objectItems("stories")};if(stories.isEmpty())return
 var index by remember{mutableIntStateOf(stories.indexOfFirst{!it.optBoolean("seen")}.coerceAtLeast(0))};val story=stories[index];val author=group.optJSONObject("author")?:JSONObject()
 val storyId = story.getLong("id")
 var videoDisplayed by remember(storyId) { mutableStateOf(false) }
 val ballots = remember(api, group) { mutableStateMapOf<Long, StoryBallot>() }
 val poll = (story.optJSONArray("options")?.length() ?: 0) in 2..5
 val soundtrack = story.optJSONObject("music")?.takeIf { story.optJSONObject("photo") != null }
 var paused by remember(storyId) { mutableStateOf(poll) }
 var holding by remember(index){mutableStateOf(false)};var settings by remember{mutableStateOf(false)};var progress by remember(index){mutableFloatStateOf(0f)};var ready by remember(index){mutableStateOf(false)};var error by remember(index){mutableStateOf("")};var revision by remember{mutableIntStateOf(0)}
 var bitmap by remember(index){mutableStateOf<android.graphics.Bitmap?>(null)}
 val video = story.optJSONObject("video")
 val limited = limitAutoplay()
 var allowVideo by remember(index) { mutableStateOf(false) }
 var muted by remember { mutableStateOf(true) }
 val owner=LocalLifecycleOwner.current;var resumed by remember{mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))}
 DisposableEffect(owner){val observer=LifecycleEventObserver{_,_->resumed=owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)};owner.lifecycle.addObserver(observer);onDispose{owner.lifecycle.removeObserver(observer)}}
 fun next(){if(index<stories.lastIndex)index++ else onClose()}
 LaunchedEffect(index,revision){error="";ready=false;try{story.optJSONObject("photo")?.let{val bytes=api.download(api.mediaPath(it.getString("url")));bitmap=withContext(Dispatchers.Default){val options=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(bytes,0,bytes.size,options);var sample=1;while(maxOf(options.outWidth,options.outHeight)/sample>2000)sample*=2;BitmapFactory.decodeByteArray(bytes,0,bytes.size,BitmapFactory.Options().apply{inSampleSize=sample})?:error("Не удалось прочитать фото")}};ready=true}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty().ifBlank{"Не удалось загрузить историю"};ready=false}}
 // A data saver placeholder and a failed load are not story views.
 LaunchedEffect(storyId,ready,resumed,videoDisplayed) {
  if(ready && resumed && (bitmap!=null || videoDisplayed)) {
   try { api.request("/stories/$storyId/view",JSONObject()) }
   catch(e:CancellationException){throw e}
   catch(_:Exception){ /* The viewer can still use media already on the device. */ }
  }
 }
 LaunchedEffect(index,paused,holding,settings,resumed,ready,video){if(ready&&!paused&&!holding&&!settings&&resumed&&video==null){while(progress<1f){delay(50);progress=(progress+.01f).coerceAtMost(1f)};next()}}
 StoryWindow(onClose){Column(Modifier.fillMaxSize().background(Color(0xFF0C111B)).padding(horizontal=8.dp,vertical=6.dp)){
 Box(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(Brush.verticalGradient(listOf(Color(0xFF233552),Color(0xFF111722)))),contentAlignment=Alignment.Center){
 // The gesture layer is beneath the controls: holding a photo pauses its timer.
 Box(Modifier.fillMaxSize().pointerInput(index){detectTapGestures(onPress={holding=true;try{tryAwaitRelease()}finally{holding=false}},onTap={if(it.x<size.width/3){if(index>0)index--}else next()})}){
 if (ready && video != null) {
  if (limited && !allowVideo) {
   RemoteArtwork(api, video.optString("poster_url"), Modifier.fillMaxSize())
   Button(onClick = { allowVideo = true }, modifier = Modifier.align(Alignment.Center)) { Text("Загрузить видео") }
  } else key(story.getLong("id")) {
   ClipPlayback(api, video, postId = 0L, active = resumed, preload = false, muted = muted,
    suspended = paused || holding || settings, onViewed = { videoDisplayed=true }, onDoubleTap = {},
    storyProgress = { progress = it }, storyEnd = { next() })
  }
 }
 bitmap?.let{Image(it.asImageBitmap(),"История ${index+1}",Modifier.fillMaxSize(),contentScale=ContentScale.Fit)}
 }
 Box(Modifier.fillMaxWidth().height(160.dp).align(Alignment.TopCenter).background(Brush.verticalGradient(listOf(Color.Black.copy(alpha=.78f),Color.Transparent))))
 Column(Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(12.dp)){
 Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){stories.forEachIndexed{i,_->LinearProgressIndicator(progress={if(i<index)1f else if(i==index)progress else 0f},modifier=Modifier.weight(1f).height(3.dp).clip(CircleShape),color=Color.White,trackColor=Color.White.copy(alpha=.24f))}}
 Row(Modifier.padding(top=10.dp),verticalAlignment=Alignment.CenterVertically){
 RemoteArtwork(api,author.optString("avatar_url"),Modifier.size(42.dp).border(1.dp,Color.White.copy(alpha=.5f),CircleShape).padding(3.dp).clip(CircleShape))
 Column(Modifier.weight(1f).padding(horizontal=10.dp)){Text((author.optString("first_name")+" "+author.optString("last_name")).trim().ifBlank{"История"},fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis,color=Color.White);Text(feedDate(story.optString("created_at")),style=MaterialTheme.typography.labelSmall,color=Color.White.copy(alpha=.75f))}
 if (video != null) StoryControl(if(muted) Icons.Default.VolumeOff else Icons.Default.VolumeUp,
  if(muted) "Включить звук истории" else "Выключить звук истории"){ muted = !muted }
 StoryControl(if(paused)Icons.Default.PlayArrow else Icons.Default.Pause,if(paused)"Продолжить историю"else "Приостановить историю"){paused=!paused}
 StoryControl(Icons.Default.Close,"Закрыть историю",onClick=onClose)
 }
 }
 if(!ready&&error.isBlank())Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(16.dp)){CircularProgressIndicator(color=Color.White,strokeWidth=2.dp);Text("Загружаем историю…",color=Color.White.copy(alpha=.8f))}
 if(error.isNotBlank())Surface(color=Color(0xEE182232),shape=RoundedCornerShape(24.dp),modifier=Modifier.padding(24.dp)){Column(Modifier.padding(24.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(12.dp)){Icon(Icons.Default.CloudOff,null,Modifier.size(36.dp));Text("История пока недоступна",style=MaterialTheme.typography.titleMedium);Text(error,style=MaterialTheme.typography.bodySmall);Button(onClick={revision++}){Icon(Icons.Default.Refresh,null);Spacer(Modifier.width(8.dp));Text("Повторить")}}}
 val caption=story.optString("caption")
 if (ready && (poll || soundtrack != null)) key(storyId) {
  BoxWithConstraints(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(10.dp)) {
   Box(Modifier.heightIn(max = maxHeight * .60f)) {
    StoryInteraction(api, story, soundtrack, foreground = resumed && !settings && !holding,
     paused = paused, pause = { paused = true }, current = ballots[storyId], saved = { ballots[storyId] = it })
   }
  }
 } else if(caption.isNotBlank())Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent,Color.Black.copy(alpha=.88f)))).padding(start=20.dp,end=20.dp,top=48.dp,bottom=24.dp)){Text(caption,color=Color.White,style=MaterialTheme.typography.bodyLarge,maxLines=6,overflow=TextOverflow.Ellipsis)}
 }
 Row(Modifier.fillMaxWidth().padding(top=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
 StoryControl(Icons.Default.ChevronLeft,"Предыдущая история",enabled=index>0){index--}
 Column(Modifier.weight(1f),horizontalAlignment=Alignment.CenterHorizontally){Text("${index+1} / ${stories.size}",style=MaterialTheme.typography.labelLarge,color=Color.White);Text(if(paused||holding)"Просмотр приостановлен"else "Удерживайте для паузы",style=MaterialTheme.typography.labelSmall,textAlign=androidx.compose.ui.text.style.TextAlign.Center,color=Color(0xFF9CAAC0))}
 StoryControl(Icons.Default.Settings,"Настройки историй"){settings=true}
 StoryControl(if(index==stories.lastIndex)Icons.Default.Check else Icons.Default.ChevronRight,if(index==stories.lastIndex)"Завершить просмотр"else "Следующая история"){next()}
 }
 }}
 if(settings)StorySettings(api){settings=false}

}

@Composable private fun StoryControl(icon:androidx.compose.ui.graphics.vector.ImageVector,label:String,enabled:Boolean=true,onClick:()->Unit){
 IconButton(onClick=onClick,enabled=enabled,modifier=Modifier.size(48.dp)){
 Box(Modifier.size(40.dp).clip(CircleShape).background(Color.White.copy(alpha=if(enabled).12f else .04f)),contentAlignment=Alignment.Center){Icon(icon,label,tint=Color.White.copy(alpha=if(enabled)1f else .3f),modifier=Modifier.size(22.dp))}
 }
}
