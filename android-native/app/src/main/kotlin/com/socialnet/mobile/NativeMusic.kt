package com.socialnet.mobile

import android.content.Context
import android.media.MediaPlayer
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioFocusRequest
import android.media.audiofx.Equalizer

import android.graphics.BitmapFactory
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONObject

internal fun time(ms:Int)="${ms/60000}:${(ms/1000%60).toString().padStart(2,'0')}"
@Composable internal fun Cover(api:SocialnetApi,t:JSONObject?,modifier:Modifier,fit:Boolean=false,original:Boolean=false,emitColor:Boolean=true,onColor:(Color)->Unit={}){
 var refreshed by remember(t){mutableStateOf(t)}
 // Refresh metadata for old restored queues; offline playback keeps its cached cover.
 LaunchedEffect(t?.optString("id"),fit){if(fit)t?.optString("id")?.takeIf{it.isNotBlank()}?.let{id->try{refreshed=api.request("/tracks/$id")}catch(e:CancellationException){throw e}catch(_:Exception){}}}
 val url=musicCoverURL(refreshed,if(original)ArtworkVariant.ORIGINAL else if(fit)ArtworkVariant.LARGE else ArtworkVariant.THUMB)
 var targetPixels by remember{mutableIntStateOf(if(fit)1080 else 160)}
 var bitmap by remember(url){mutableStateOf<android.graphics.Bitmap?>(null)}
 var shade by remember(url){mutableStateOf(Color(0xFF354B43))}
 val notifyColor by rememberUpdatedState(onColor)
 LaunchedEffect(shade,emitColor){if(emitColor)notifyColor(shade)}
 LaunchedEffect(url,targetPixels){if(url.isNotBlank())try{val bytes=api.download(api.mediaPath(url));bitmap=withContext(Dispatchers.Default){val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds);val options=BitmapFactory.Options().apply{inSampleSize=artworkSampleSize(bounds.outWidth,bounds.outHeight,targetPixels)};BitmapFactory.decodeByteArray(bytes,0,bytes.size,options)}
 bitmap?.let{b->shade=withContext(Dispatchers.Default){var r=0L;var g=0L;var blue=0L;var count=0;for(y in 0 until b.height step maxOf(1,b.height/24))for(x in 0 until b.width step maxOf(1,b.width/24)){val c=b.getPixel(x,y);val red=android.graphics.Color.red(c);val green=android.graphics.Color.green(c);val bl=android.graphics.Color.blue(c);val weight=1+(maxOf(red,green,bl)-minOf(red,green,bl))/24;r+=red*weight;g+=green*weight;blue+=bl*weight;count+=weight};Color(android.graphics.Color.rgb((r/count*0.65).toInt(),(g/count*0.65).toInt(),(blue/count*0.65).toInt()))}}}catch(e:CancellationException){throw e}catch(_:Exception){}}
 Box(modifier.onSizeChanged{targetPixels=maxOf(it.width,it.height).coerceIn(64,2048)}.clip(RoundedCornerShape(if(fit)24.dp else 12.dp)).background(Brush.linearGradient(listOf(Color(0xFF345B64),Color(0xFF19172C)))),contentAlignment=Alignment.Center){if(bitmap!=null)Image(bitmap!!.asImageBitmap(),if(fit)"Обложка: ${t?.optString("title").orEmpty()}"else null,Modifier.fillMaxSize(),contentScale=if(fit)ContentScale.Fit else ContentScale.Crop)else Icon(Icons.Default.MusicNote,null,Modifier.size(48.dp),tint=Color.White)}
}
private val VkBlue: Color @Composable get() = MaterialTheme.colorScheme.primary
@Composable fun MusicMini(api:SocialnetApi,s:MusicSession,onOpen:()->Unit){s.current?.let{t->
 Surface(color=MaterialTheme.colorScheme.surfaceContainer,contentColor=VkBlue){Column{
 HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
 Row(Modifier.fillMaxWidth().heightIn(min=56.dp),verticalAlignment=Alignment.CenterVertically){
 IconButton(onClick={s.toggle()},enabled=!s.loading){if(s.loading)CircularProgressIndicator(Modifier.size(22.dp),color=VkBlue,strokeWidth=2.dp)else Icon(if(s.playing)Icons.Default.Pause else Icons.Default.PlayArrow,"Пуск / пауза",Modifier.size(22.dp))}
 Column(Modifier.weight(1f).clickable(onClick=onOpen).padding(vertical=2.dp),horizontalAlignment=Alignment.CenterHorizontally){
 Text(t.optString("title"),color=MaterialTheme.colorScheme.onSurface,style=MaterialTheme.typography.labelLarge,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
 Text(t.optString("artist").trim('\uFEFF'),color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.labelSmall,maxLines=1,overflow=TextOverflow.Ellipsis)
 }
 IconButton(onClick={s.toggleSaved()},enabled=!s.saving){Icon(if(s.saved)Icons.Default.Check else Icons.Default.Add,if(s.saved)"Убрать из моей музыки"else "Добавить в мою музыку")}
 IconButton(onClick={if(s.playing)s.next()else s.close()},enabled=!s.loading){Icon(if(s.playing)Icons.Default.SkipNext else Icons.Default.Close,if(s.playing)"Следующий трек"else "Закрыть плеер",Modifier.size(22.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)}
 }
 }}
}}
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun MusicFull(api:SocialnetApi,s:MusicSession,onClose:()->Unit){
 val context=LocalContext.current
 ObserveMusicAnalysis(s)
 val mixScope=rememberCoroutineScope()
 var mixing by remember { mutableStateOf(false) }
 fun makeMix(seed:JSONObject){
  if(mixing)return
  mixing=true
  mixScope.launch{
   try{
    val user=api.request("/users/me").getLong("id")
    val tags=JSONObject(context.getSharedPreferences("music-discovery",0).getString("genres-$user","{}")?:"{}")
    val hidden=api.request("/music/preferences").optJSONArray("hidden")?.let{a-> (0 until a.length()).mapTo(mutableSetOf()){a.optString(it)} }.orEmpty()
    val catalog=api.request("/music/catalog").objectItems()
    val mix=trackMix(seed,(catalog+s.queue).shuffled(),hidden,{it.optString("id")},{it.optString("artist")},{tags.optString(it.optString("id"))})
    if(s.current!==seed)return@launch
    if(mix.size>1)s.useTrackMix(seed,mix)
    else android.widget.Toast.makeText(context,R.string.player_mix_empty,android.widget.Toast.LENGTH_SHORT).show()
   }catch(e:CancellationException){throw e}
   catch(e:Exception){android.widget.Toast.makeText(context,mobileOperationError(e),android.widget.Toast.LENGTH_SHORT).show()}
   finally{mixing=false}
  }
 }
 var artistPage by remember{mutableStateOf<String?>(null)}
 var showLargeCover by rememberSaveable{mutableStateOf(false)}
 var sheet by remember{mutableStateOf("")}
 val credit=s.current?.optString("artist").orEmpty().trim('\uFEFF')
 val names=remember(credit){musicArtists(credit)}
 val artistLabel=stringResource(if(names.size>1) R.string.player_artists else R.string.player_go_artist)
 val lyricsLabel=stringResource(R.string.player_lyrics)
 fun showArtist(){
  sheet=if(names.size>1) "artists" else ""
  if(names.size==1) artistPage=names.first()
 }
 var playlist by remember{mutableStateOf<List<JSONObject>?>(null)}
 var coverColor by remember(s.current?.optString("id")){mutableStateOf(Color(0xFF354B43))}
 var waveColor by remember(s.current?.optString("id")){mutableStateOf(Color(0xFF65E5A5))}
 MaterialTheme(colorScheme=com.socialnet.mobile.theme.SocialDarkColors){
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
 Surface(Modifier.fillMaxSize(),color=Color(0xFF111918),contentColor=Color.White){
 Column(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(coverColor,coverColor.copy(alpha=.65f),Color(0xFF101218)))).systemBarsPadding().verticalScroll(rememberScrollState())){
 MusicPlayerHeader(s,onClose,{sheet="tv"}){s.current?.let{shareMusic(context,it)}}
 if(mixing)LinearProgressIndicator(Modifier.fillMaxWidth())
 BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical=20.dp),contentAlignment=Alignment.Center){
 val side=minOf((maxWidth-32.dp).coerceAtLeast(1.dp),520.dp)
 val pager=rememberPagerState(initialPage=s.index.coerceAtLeast(0),pageCount={s.queue.size})
 LaunchedEffect(s.index){if(s.index in s.queue.indices&&pager.currentPage!=s.index)pager.animateScrollToPage(s.index)}
 LaunchedEffect(pager){snapshotFlow{pager.settledPage}.collect{page->if(!pager.isScrollInProgress&&page in s.queue.indices&&page!=s.index)s.start(s.queue,page)}}
 HorizontalPager(state=pager,contentPadding=PaddingValues(horizontal=(maxWidth-side)/2),pageSpacing=16.dp,modifier=Modifier.fillMaxWidth(),key={s.queue[it].optString("id")+it}){page->
 val track=s.queue[page]
 Column(horizontalAlignment=Alignment.CenterHorizontally){Box{
 Cover(api,track,Modifier.size(side).clickable(onClickLabel="Увеличить обложку"){showLargeCover=true},fit=true,emitColor=page==s.index,onColor={coverColor=it;val hsv=FloatArray(3);android.graphics.Color.RGBToHSV((it.red*255).toInt(),(it.green*255).toInt(),(it.blue*255).toInt(),hsv);hsv[2]=.95f;waveColor=Color(android.graphics.Color.HSVToColor(hsv))})
 FilledIconButton(onClick={showLargeCover=true},modifier=Modifier.align(Alignment.BottomEnd).padding(8.dp).size(44.dp),colors=IconButtonDefaults.filledIconButtonColors(containerColor=Color.Black.copy(alpha=.45f),contentColor=Color.White)){Icon(Icons.Default.OpenInFull,"Увеличить обложку")}
 }
 if(track.optString("cover_url").isBlank())Text("У трека нет обложки",Modifier.padding(top=8.dp),color=Color.LightGray,style=MaterialTheme.typography.bodySmall)
 }
 }
 }
 Column(Modifier.fillMaxWidth().padding(horizontal=16.dp)){
 Row(verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text(s.current?.optString("title").orEmpty(),style=MaterialTheme.typography.headlineMedium,maxLines=1,overflow=TextOverflow.Ellipsis);Text(credit,modifier=Modifier.clickable(enabled=names.isNotEmpty(),onClickLabel=artistLabel){showArtist()}.padding(vertical=5.dp),color=Color(0xFFB3B3B3),maxLines=1,overflow=TextOverflow.Ellipsis)};FilledIconButton(onClick={s.toggleSaved()},enabled=!s.saving,modifier=Modifier.size(44.dp),colors=IconButtonDefaults.filledIconButtonColors(containerColor=Color.White,contentColor=Color.Black)){Icon(if(s.saved)Icons.Default.Check else Icons.Default.Add,if(s.saved)"Убрать из моей музыки"else "Добавить в мою музыку")};Spacer(Modifier.width(12.dp));FilledIconButton(onClick={sheet="actions"},modifier=Modifier.size(44.dp),colors=IconButtonDefaults.filledIconButtonColors(containerColor=Color.White.copy(alpha=.18f),contentColor=Color.White)){Icon(Icons.Default.MoreVert,"Действия с треком")}}
 Row(Modifier.fillMaxWidth().padding(vertical=20.dp).horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){s.current?.let{t->Button(onClick={if(s.downloaded(t))s.removeDownload(t)else s.download(t)},enabled=s.downloadState(t).let{it.isBlank()||it=="Повторить"},shape=RoundedCornerShape(12.dp),colors=ButtonDefaults.buttonColors(containerColor=Color.White.copy(alpha=.18f),contentColor=Color.White)){Icon(if(s.downloaded(t))Icons.Default.DownloadDone else Icons.Default.Download,null);Spacer(Modifier.width(8.dp));Text(if(s.downloaded(t))"Скачано"else s.downloadState(t).ifBlank{"Скачать"})};Button(onClick={s.current?.let{playlist=listOf(it)}},shape=RoundedCornerShape(12.dp),colors=ButtonDefaults.buttonColors(containerColor=Color.White.copy(alpha=.18f),contentColor=Color.White)){Icon(Icons.Default.PlaylistAdd,null);Spacer(Modifier.width(8.dp));Text("В плейлист")}}
 }
 if(s.loading)LinearProgressIndicator(Modifier.fillMaxWidth());if(s.error.isNotBlank()){Text(s.error,color=Color(0xFFFFB4AB),maxLines=2);TextButton(onClick={s.retry()}){Text("Повторить загрузку")}}
 PlaybackWave(s.playing,Modifier.fillMaxWidth().height(if(s.animationStyle=="spectrum")72.dp else 48.dp),color=waveColor,progress=if(s.duration>0)s.elapsed.toFloat()/s.duration else 0f,onSeek=if(s.duration>0&&!s.loading)({fraction:Float->s.seek((fraction*s.duration).toInt())})else null,spectrum=if(s.analysisEnabled)s.spectrum else null,showSpectrum=s.analysisEnabled&&s.spectrumMode,amplitudeScale=s.waveAmplitude,bassGain=s.bassSensitivity,visualStyle=s.animationStyle,frequencyScale=s.waveFrequency,hapticSeek=s.hapticSeek)
 MusicAnalysisSummary(s)
 Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text(time(s.elapsed),style=MaterialTheme.typography.labelMedium);Text("−"+time((s.duration-s.elapsed).coerceAtLeast(0)),style=MaterialTheme.typography.labelMedium)}
 Row(Modifier.fillMaxWidth().padding(top=20.dp,bottom=28.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){IconToggleButton(s.shuffle,{s.changeShuffle(it)}){Icon(Icons.Default.Shuffle,"Перемешать",tint=if(s.shuffle)Color.White else Color.White.copy(alpha=.45f))};IconButton(onClick={s.previous()},modifier=Modifier.size(56.dp)){Icon(Icons.Default.SkipPrevious,"Предыдущий",Modifier.size(40.dp))};IconButton(onClick={s.toggle()},enabled=!s.loading,modifier=Modifier.size(80.dp)){Icon(if(s.playing)Icons.Default.Pause else Icons.Default.PlayArrow,"Пуск / пауза",Modifier.size(72.dp))};IconButton(onClick={s.next()},modifier=Modifier.size(56.dp)){Icon(Icons.Default.SkipNext,"Следующий",Modifier.size(40.dp))};IconButton(onClick={s.cycleRepeat()}){Icon(if(s.repeat)Icons.Default.RepeatOne else Icons.Default.Repeat,when{ s.repeat->"Повтор трека: включён";s.repeatAll->"Повтор очереди: включён";else->"Повтор выключен"},tint=if(s.repeat||s.repeatAll)Color.White else Color.White.copy(alpha=.45f))}}
 }
 Surface(color=coverColor,contentColor=Color.White,shape=RoundedCornerShape(topStart=24.dp,topEnd=24.dp)){
 Row(Modifier.fillMaxWidth().padding(horizontal=24.dp,vertical=16.dp),horizontalArrangement=Arrangement.SpaceBetween){TextButton(onClick={sheet="queue"}){Text("Очередь  ${s.queue.size}",color=Color.White,style=MaterialTheme.typography.titleMedium)};TextButton(onClick={sheet="lyrics"}){Text(lyricsLabel,color=Color.White,style=MaterialTheme.typography.titleMedium)}}
 }
 }}}
 if(showLargeCover)LargeMusicCover(api,s.current,coverColor){showLargeCover=false}
 if(sheet=="tv"){
  val target=s.current?.let { track -> tvMedia(BuildConfig.SERVER_URL,track.optString("url"),track.optString("title"),track.optString("artist"))?.takeIf { it.music } }
  TvOutput(target,audio=true,position={tvStart(s.positionMs,s.duration.toLong())},pause={s.pause()},resume={s.seek(it);s.resume()}){sheet=""}
 }else if(sheet=="artists") {
  val track=s.current
  if(track!=null && names.isNotEmpty()) PlayerArtists(api,s,track,dismiss={sheet=""}){name->sheet="";artistPage=name}
  else LaunchedEffect(Unit){sheet=""}
 }else if(sheet=="lyrics"){
  val track=s.current
  if(track!=null) PlayerLyrics(api,s,track,coverColor){sheet=""}
  else LaunchedEffect(Unit){sheet=""}
 }else if(sheet.isNotBlank())ModalBottomSheet(onDismissRequest={sheet=""},containerColor=if(sheet=="queue")coverColor else Color(0xFF1D2020),contentColor=Color.White){Column(Modifier.fillMaxWidth().padding(20.dp).verticalScroll(rememberScrollState())){if(sheet=="queue")Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly){TextButton(onClick={sheet="queue"}){Text("Очередь  ${s.queue.size}",color=Color.White,style=MaterialTheme.typography.titleLarge)};TextButton(onClick={sheet="lyrics"}){Text(lyricsLabel,color=Color.White,style=MaterialTheme.typography.titleLarge)}}else Text(if(sheet=="actions")"Действия с треком"else if(sheet=="animation")"Анимация"else "Настройки звука",style=MaterialTheme.typography.headlineSmall)
 if(sheet=="actions"){
 s.current?.let{t->
 ListItem(headlineContent={Text(t.optString("title"))},supportingContent={Text(t.optString("artist"))},leadingContent={Cover(api,t,Modifier.size(52.dp))})

 PlayerAction("Добавить в плейлист",Icons.Default.PlaylistAdd){playlist=listOf(t);sheet=""}
 PlayerAction(if(s.downloaded(t))"Удалить скачанную копию"else "Скачать",Icons.Default.Download,enabled=s.downloadState(t).let{it.isBlank()||it=="Повторить"}){if(s.downloaded(t))s.removeDownload(t)else s.download(t);sheet=""}
 PlayerAction(stringResource(R.string.player_share_track),Icons.Default.Share){shareMusic(context,t)}
 PlayerAction(stringResource(R.string.player_start_mix),Icons.Default.Shuffle){sheet="";makeMix(t)}
 PlayerAction(artistLabel,Icons.Default.Person,enabled=names.isNotEmpty()){showArtist()}
 PlayerAction("Очередь воспроизведения",Icons.Default.QueueMusic){sheet="queue"}
 PlayerAction(stringResource(R.string.player_song_lyrics),Icons.Default.Article){sheet="lyrics"}
 PlayerAction("Выбрать устройство",Icons.Default.Cast){sheet="tv"}
 PlayerAction("Эквалайзер",Icons.Default.Tune){sheet="equalizer"}
 PlayerAction("Анимация",Icons.Default.GraphicEq){sheet="animation"}
 PlayerAction("Настройки воспроизведения",Icons.Default.Settings){sheet="settings"}
 PlayerAction("Остановить и закрыть плеер",Icons.Default.Close){s.close();sheet="";onClose()}
 PlayerAction(if(s.saved)"Удалить из моей музыки"else "Добавить в мою музыку",if(s.saved)Icons.Default.RemoveCircleOutline else Icons.Default.Add,enabled=!s.saving){s.toggleSaved();sheet=""}
 }
 }else if(sheet=="equalizer"){MusicEqualizerControls(s)}else if(sheet=="animation"){MusicAnalysisControls(s)}else if(sheet=="queue"){OutlinedButton(onClick={playlist=s.queue.toList()},enabled=s.queue.isNotEmpty(),modifier=Modifier.fillMaxWidth()){Icon(Icons.Default.PlaylistAdd,null);Text("Сохранить как плейлист")};MusicQueue(s,api)}else{
 Row(verticalAlignment=Alignment.CenterVertically){Text("Сохранять кэш музыки",Modifier.weight(1f));Switch(s.cacheEnabled,{s.changeCacheEnabled(it)})}
 Text("Треки сохраняются после начала прослушивания, в том числе через мобильный интернет. Полностью сохранённые треки доступны без сети.",style=MaterialTheme.typography.bodySmall)
 Text("Кэш: ${"%.1f".format(s.cacheBytes/1048576.0)} МБ · ${s.cachedTracks.size} треков")
 CacheLimitControl(s)
 if(s.cacheStatus.isNotBlank())Text(s.cacheStatus,style=MaterialTheme.typography.bodySmall)
 TextButton(onClick={s.clearCache()}){Text("Очистить кэш")}
 Text("Скачанные вручную треки не удаляются. При заполнении кэша удаляются давно не использовавшиеся треки.",style=MaterialTheme.typography.bodySmall)
 HorizontalDivider(Modifier.padding(vertical=16.dp))
 Text("Плавный переход · ${s.crossfade} с");Slider(s.crossfade.toFloat(),{s.changeCrossfade(it.toInt())},valueRange=0f..12f,steps=11);Text("0 — без перехода",style=MaterialTheme.typography.bodySmall)
 Text("Громкость");Slider(s.volume,{s.setLoudness(it)})
 MusicAnalysisControls(s)
 Text(when{ s.sleepAt == -1L -> "Пауза после текущего трека"; s.sleepAt>0 -> "Таймер сна включён"; else -> "Таймер сна" })
 Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
  listOf(0,-1,15,30,45,60,90).forEach{m->TextButton(onClick={s.sleep(m)}){Text(when(m){0->"Выкл."; -1->"До конца трека"; else->"$m мин"})}}
 }
 PlayerAction("Эквалайзер · "+(MusicEqualizer.preset(s.eqMode)?.title?:"Свой режим"),Icons.Default.Tune){sheet="equalizer"}
 };Spacer(Modifier.height(24.dp))}}
 playlist?.let{PlayerPlaylistDialog(api,it){playlist=null}}
 artistPage?.let{ArtistScreen(api,s,it){artistPage=null}}
 }
}

@Composable private fun LargeMusicCover(api:SocialnetApi,track:JSONObject?,color:Color,onClose:()->Unit){
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
  Surface(Modifier.fillMaxSize(),color=Color(0xFF101218),contentColor=Color.White){
   Column(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(color,Color(0xFF101218)))).systemBarsPadding()){
    Row(Modifier.fillMaxWidth().padding(horizontal=8.dp),verticalAlignment=Alignment.CenterVertically){
     IconButton(onClick=onClose){Icon(Icons.Default.Close,"Закрыть обложку")}
     Text("Обложка трека",style=MaterialTheme.typography.titleMedium)
    }
    BoxWithConstraints(Modifier.fillMaxWidth().weight(1f).padding(12.dp),contentAlignment=Alignment.Center){
     val side=minOf(maxWidth,maxHeight,720.dp).coerceAtLeast(1.dp)
     Cover(api,track,Modifier.size(side),fit=true,original=true,emitColor=false)
    }
    Column(Modifier.fillMaxWidth().padding(horizontal=24.dp,vertical=16.dp),horizontalAlignment=Alignment.CenterHorizontally){
     Text(track?.optString("title").orEmpty(),style=MaterialTheme.typography.titleLarge,maxLines=2,overflow=TextOverflow.Ellipsis)
     Text(track?.optString("artist").orEmpty().trim('\uFEFF'),style=MaterialTheme.typography.bodyMedium,color=Color.White.copy(alpha=.7f),maxLines=1,overflow=TextOverflow.Ellipsis)
    }
   }
  }
 }
}









@Composable private fun PlayerAction(label:String,icon:androidx.compose.ui.graphics.vector.ImageVector,enabled:Boolean=true,onClick:()->Unit){
 TextButton(onClick=onClick,enabled=enabled,modifier=Modifier.fillMaxWidth().heightIn(min=56.dp),colors=ButtonDefaults.textButtonColors(contentColor=Color.White)){
 Icon(icon,null,Modifier.size(24.dp));Spacer(Modifier.width(16.dp));Text(label,Modifier.weight(1f),style=MaterialTheme.typography.bodyLarge)
 }
}
