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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.material.icons.outlined.ThumbDown
import androidx.compose.ui.unit.sp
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
private val VkBlue: Color @Composable get() = MaterialTheme.colorScheme.primary
@Composable fun MusicMini(api:SocialnetApi,s:MusicSession,onOpen:()->Unit){
 val track=s.current ?: return
 Surface(color=MaterialTheme.colorScheme.surface){
  Column {
   TrackConcertBanner(api,track)
   CompactPlayback(api,track,s,onOpen)
  }
 }
}

@Composable internal fun CompactPlayback(api:SocialnetApi,track:JSONObject,s:MusicSession,onOpen:()->Unit){
 Row(Modifier.fillMaxWidth().heightIn(min=64.dp).padding(start=16.dp,end=5.dp,top=6.dp,bottom=6.dp),
     verticalAlignment=Alignment.CenterVertically){
  Row(Modifier.weight(1f).clickable(onClickLabel=stringResource(R.string.player_back),onClick=onOpen).heightIn(min=48.dp),
      verticalAlignment=Alignment.CenterVertically){
   Cover(api,track,Modifier.size(42.dp).clip(RoundedCornerShape(8.dp)),emitColor=false)
   Column(Modifier.weight(1f).padding(start=10.dp,end=3.dp)){
    Row(verticalAlignment=Alignment.CenterVertically){
     Text(track.optString("title"),Modifier.weight(1f,fill=false),style=MaterialTheme.typography.titleMedium,
         fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
     if(track.optBoolean("explicit"))Text(" E ",style=MaterialTheme.typography.labelSmall,
         modifier=Modifier.padding(start=4.dp).border(1.dp,LocalContentColor.current.copy(alpha=.55f),RoundedCornerShape(3.dp)))
    }
    Text(track.optString("artist").trim('\uFEFF'),color=LocalContentColor.current.copy(alpha=.62f),
        style=MaterialTheme.typography.bodyMedium,maxLines=1,overflow=TextOverflow.Ellipsis)
   }
  }
  IconButton(onClick={s.toggleSaved()},enabled=!s.saving){
   Icon(if(s.saved)Icons.Default.Check else Icons.Default.Add,stringResource(if(s.saved)R.string.player_unsave else R.string.player_save_track))
  }
  IconButton(onClick={s.toggle()},enabled=!s.loading){
   if(s.loading) CircularProgressIndicator(Modifier.size(22.dp),strokeWidth=2.dp)
   else Icon(if(s.playing)Icons.Default.Pause else Icons.Default.PlayArrow,
       stringResource(if(s.playing)R.string.player_pause else R.string.player_play),Modifier.size(29.dp))
  }
  IconButton(onClick={s.next()},enabled=!s.loading){Icon(Icons.Default.SkipNext,stringResource(R.string.player_next),Modifier.size(28.dp))}
 }
}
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
 val feedback=rememberTrackFeedback(api,s,s.current?.optString("id").orEmpty())
 var removeOffline by remember { mutableStateOf<JSONObject?>(null) }
 fun showArtist(){
  sheet=if(names.size>1) "artists" else ""
  if(names.size==1) artistPage=names.first()
 }
 var playlist by remember{mutableStateOf<List<JSONObject>?>(null)}
 var coverColor by remember(s.current?.optString("id")){mutableStateOf(Color(0xFF354B43))}
 var waveColor by remember(s.current?.optString("id")){mutableStateOf(Color(0xFF65E5A5))}
 MaterialTheme(colorScheme=com.socialnet.mobile.theme.SocialDarkColors){
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
 val shade by androidx.compose.animation.animateColorAsState(lerp(Color(0xFF171717),coverColor,.46f),label="Цвет обложки")
 Surface(Modifier.fillMaxSize(),color=Color.Black,contentColor=Color.White){
 Column(Modifier.fillMaxSize().then(if(sheet=="actions") Modifier.blur(10.dp) else Modifier)
     .background(Brush.linearGradient(listOf(Color(0xFF080808),shade,Color(0xFF101010))))
     .systemBarsPadding()){
 MusicPlayerHeader(s,onClose,{sheet="tv"}){s.current?.let{shareMusic(context,it)}}
 if(mixing)LinearProgressIndicator(Modifier.fillMaxWidth())
 BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()){
 val compact=maxHeight<555.dp
 val coverHeight=(maxHeight-(if(compact) 267.dp else 325.dp)).coerceAtLeast(146.dp)
 val gap=if(compact)8.dp else 18.dp
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.SpaceEvenly){
 BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical=gap),contentAlignment=Alignment.Center){
 val side=minOf(maxWidth*.75f,coverHeight,480.dp)
 val pager=rememberPagerState(initialPage=s.index.coerceAtLeast(0),pageCount={s.queue.size})
 LaunchedEffect(s.index){if(s.index in s.queue.indices&&pager.currentPage!=s.index)pager.animateScrollToPage(s.index)}
 LaunchedEffect(pager){snapshotFlow{pager.settledPage}.collect{page->if(!pager.isScrollInProgress&&page in s.queue.indices&&page!=s.index)s.start(s.queue,page)}}
 HorizontalPager(state=pager,contentPadding=PaddingValues(horizontal=(maxWidth-side)/2),pageSpacing=16.dp,modifier=Modifier.fillMaxWidth(),key={s.queue[it].optString("id")+it}){page->
 val track=s.queue[page]
 Column(Modifier.graphicsLayer {
     val distance=kotlin.math.abs(pager.currentPage-page+pager.currentPageOffsetFraction).coerceAtMost(1f)
     scaleX=1f-.04f*distance
     scaleY=1f-.12f*distance
     alpha=1f-.2f*distance
 },horizontalAlignment=Alignment.CenterHorizontally){Box{
 Cover(api,track,Modifier.size(side).clip(RoundedCornerShape(16.dp)).clickable(onClickLabel=if(page==s.index)"Увеличить обложку" else "Включить трек"){
     if(page==s.index)showLargeCover=true else mixScope.launch{pager.animateScrollToPage(page)}
 },fit=true,animate=s.playing && page==s.index && !showLargeCover && sheet.isEmpty(),emitColor=page==s.index,onColor={coverColor=it;val hsv=FloatArray(3);android.graphics.Color.RGBToHSV((it.red*255).toInt(),(it.green*255).toInt(),(it.blue*255).toInt(),hsv);hsv[2]=.95f;waveColor=Color(android.graphics.Color.HSVToColor(hsv))})
 }
 if(track.optString("cover_url").isBlank())Text("У трека нет обложки",Modifier.padding(top=8.dp),color=Color.LightGray,style=MaterialTheme.typography.bodySmall)
 }
 }
 }
 Column(Modifier.fillMaxWidth().padding(horizontal=16.dp)){
 Row(verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text(s.current?.optString("title").orEmpty(),fontSize=22.sp,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis);Text(credit,modifier=Modifier.clickable(enabled=names.isNotEmpty(),onClickLabel=artistLabel){showArtist()}.padding(vertical=5.dp),color=Color(0xFFB3B3B3),maxLines=1,overflow=TextOverflow.Ellipsis)};FilledIconButton(onClick={s.toggleSaved()},enabled=!s.saving,modifier=Modifier.size(44.dp),colors=IconButtonDefaults.filledIconButtonColors(containerColor=Color.White,contentColor=Color.Black)){Icon(if(s.saved)Icons.Default.Check else Icons.Default.Add,if(s.saved)"Убрать из моей музыки"else "Добавить в мою музыку")};Spacer(Modifier.width(12.dp));FilledIconButton(onClick={sheet="actions"},modifier=Modifier.size(44.dp),colors=IconButtonDefaults.filledIconButtonColors(containerColor=Color.White.copy(alpha=.18f),contentColor=Color.White)){Icon(Icons.Default.MoreVert,"Действия с треком")}}
 Row(Modifier.fillMaxWidth().padding(vertical=if(compact)6.dp else 14.dp).horizontalScroll(rememberScrollState()),
     verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
     FilledIconButton(onClick=feedback.toggle,enabled=feedback.enabled,shape=RoundedCornerShape(12.dp),
         colors=IconButtonDefaults.filledIconButtonColors(containerColor=Color.White.copy(alpha=.16f),contentColor=Color.White)){
         Icon(if(feedback.hidden)Icons.Default.Undo else Icons.Outlined.ThumbDown,feedback.label)
     }
     s.current?.let{t->
         val stored=s.downloaded(t)
         val transfer=s.downloadState(t)
         PlayerChip(if(stored)"Скачано" else transfer.ifBlank{"Скачать"},
             if(stored)Icons.Default.DownloadDone else Icons.Default.Download,
             !s.downloadsBusy&&(stored||transfer.isBlank()||transfer=="Повторить")){
             if(stored)removeOffline=t else s.download(t)
         }
         PlayerChip("В плейлист",Icons.Default.PlaylistAdd){playlist=listOf(t)}
         PlayerChip("Микс по треку",Icons.Default.QueueMusic,!mixing){makeMix(t)}
     }
 }
 if(s.loading)LinearProgressIndicator(Modifier.fillMaxWidth());if(s.error.isNotBlank()){Text(s.error,color=Color(0xFFFFB4AB),maxLines=2);TextButton(onClick={s.retry()}){Text("Повторить загрузку")}}
 PlaybackWave(s.playing,Modifier.fillMaxWidth().height(if(s.animationStyle=="spectrum")72.dp else 40.dp),color=if(s.animationStyle=="line") Color.White else waveColor,progress=if(s.duration>0)s.elapsed.toFloat()/s.duration else 0f,onSeek=if(s.duration>0&&!s.loading)({fraction:Float->s.seek((fraction*s.duration).toInt())})else null,spectrum=if(s.analysisEnabled)s.spectrum else null,showSpectrum=s.analysisEnabled&&s.spectrumMode,amplitudeScale=s.waveAmplitude,bassGain=s.bassSensitivity,visualStyle=s.animationStyle,frequencyScale=s.waveFrequency,hapticSeek=s.hapticSeek)
 MusicAnalysisSummary(s)
 Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text(time(s.elapsed),color=Color.White.copy(.84f),style=MaterialTheme.typography.labelMedium);Text("−"+time((s.duration-s.elapsed).coerceAtLeast(0)),style=MaterialTheme.typography.labelMedium)}
 Row(Modifier.fillMaxWidth().padding(vertical=if(compact) 4.dp else 12.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){IconToggleButton(s.shuffle,{s.changeShuffle(it)}){Icon(Icons.Default.Shuffle,"Перемешать",tint=if(s.shuffle)Color.White else Color.White.copy(alpha=.45f))};IconButton(onClick={s.previous()},modifier=Modifier.size(56.dp)){Icon(Icons.Default.SkipPrevious,"Предыдущий",Modifier.size(40.dp))};IconButton(onClick={s.toggle()},enabled=!s.loading,modifier=Modifier.size(if(compact) 62.dp else 72.dp)){Icon(if(s.playing)Icons.Default.Pause else Icons.Default.PlayArrow,"Пуск / пауза",Modifier.size(56.dp))};IconButton(onClick={s.next()},modifier=Modifier.size(56.dp)){Icon(Icons.Default.SkipNext,"Следующий",Modifier.size(40.dp))};IconButton(onClick={s.cycleRepeat()}){Icon(if(s.repeat)Icons.Default.RepeatOne else Icons.Default.Repeat,when{ s.repeat->"Повтор трека: включён";s.repeatAll->"Повтор очереди: включён";else->"Повтор выключен"},tint=if(s.repeat||s.repeatAll)Color.White else Color.White.copy(alpha=.45f))}}
 }
 }
 }
 Surface(color=lerp(Color(0xFF222222),shade,.25f),contentColor=Color.White,shape=RoundedCornerShape(topStart=20.dp,topEnd=20.dp)){
     Column(horizontalAlignment=Alignment.CenterHorizontally){
         Box(Modifier.padding(top=8.dp).size(36.dp,4.dp).background(Color.White.copy(.24f),RoundedCornerShape(2.dp)))
         Row(Modifier.fillMaxWidth().padding(vertical=4.dp)){
             TextButton(modifier=Modifier.weight(1f).playerSwipe(up=true){sheet="queue"},onClick={sheet="queue"}){
                 Text("Очередь",color=Color.White,style=MaterialTheme.typography.titleMedium)
                 Spacer(Modifier.width(6.dp))
                 Text(s.queue.size.toString(),Modifier.background(Color.White.copy(.1f),RoundedCornerShape(18.dp)).padding(horizontal=6.dp,vertical=2.dp),
                     color=Color.White,style=MaterialTheme.typography.labelMedium)
             }
             TextButton(modifier=Modifier.weight(1f).playerSwipe(up=true){sheet="lyrics"},onClick={sheet="lyrics"}){
                 Text(lyricsLabel,color=Color.White,style=MaterialTheme.typography.titleMedium)
             }
         }
     }
 }
 }}}
 removeOffline?.let{track->
     AlertDialog(onDismissRequest={removeOffline=null},title={Text("Удалить скачанную копию?")},
         text={Text(track.optString("title")+" останется в вашей музыке.")},
         confirmButton={TextButton(onClick={s.removeDownload(track);removeOffline=null}){Text("Удалить")}},
         dismissButton={TextButton(onClick={removeOffline=null}){Text("Отмена")}})
 }
 if(showLargeCover)LargeMusicCover(api,s.current,coverColor){showLargeCover=false}
 if(sheet=="tv"){
  val target=s.current?.let { track -> tvMedia(BuildConfig.SERVER_URL,track.optString("url"),track.optString("title"),track.optString("artist"))?.takeIf { it.music } }
  val tvQueue=remember(s.queue){s.queue.mapNotNull{track->tvMedia(BuildConfig.SERVER_URL,track.optString("url"),track.optString("title"),track.optString("artist"))?.takeIf{it.music}}.takeIf{it.size==s.queue.size}.orEmpty()}
  TvOutput(target,audio=true,queue=tvQueue,index=s.index,position={tvStart(s.positionMs,s.duration.toLong())},pause={s.pause()},resume={s.seek(it);s.resume()}){sheet=""}
 }else if(sheet=="artists") {
  val track=s.current
  if(track!=null && names.isNotEmpty()) PlayerArtists(api,s,track,dismiss={sheet=""}){name->sheet="";artistPage=name}
  else LaunchedEffect(Unit){sheet=""}
 }else if(sheet=="lyrics"||sheet=="queue"){
  val track=s.current
  if(track!=null) PlaybackSheet(api,s,track,coverColor,lyrics=sheet=="lyrics",
   select={sheet=if(it)"lyrics" else "queue"},savePlaylist={playlist=s.queue.toList()},dismiss={sheet=""})
  else LaunchedEffect(Unit){sheet=""}
 }else if(sheet=="actions"||sheet=="album"){
  val track=s.current
  if(track==null)LaunchedEffect(Unit){sheet=""}
  else if(sheet=="album")AlbumSheet(api,s,track){sheet=""}
  else TrackActions(api,s,track,feedback,names.size,openArtist=::showArtist,
   mix={sheet="";makeMix(track)},playlist={playlist=listOf(track);sheet=""},navigate={sheet=it})
 }else if(sheet.isNotBlank())ModalBottomSheet(onDismissRequest={sheet=""},containerColor=Color(0xFF1D2020),contentColor=Color.White){
  Column(Modifier.fillMaxWidth().padding(20.dp).verticalScroll(rememberScrollState())){
   Text(if(sheet=="animation")"Анимация"else "Настройки воспроизведения",style=MaterialTheme.typography.headlineSmall)
   if(sheet=="settings"){
    ListenControls(api,s)
    s.current?.let { t ->
     val start=s.elapsed/1000
     val end=minOf(start+30,t.optInt("duration_sec"))
     if(end>start)PlayerAction("Поделиться фрагментом · "+time(start*1000)+" – "+time(end*1000),Icons.Default.Share){
      shareMusic(context,t,start to end)
     }
    }
    PlayerAction("Очередь воспроизведения",Icons.Default.QueueMusic){sheet="queue"}
    PlayerAction(stringResource(R.string.player_song_lyrics),Icons.Default.Article){sheet="lyrics"}
    PlayerAction("Выбрать устройство",Icons.Default.Cast){sheet="tv"}
    PlayerAction("Анимация",Icons.Default.GraphicEq){sheet="animation"}
   }
   if(sheet=="equalizer"){MusicEqualizerControls(s)}else if(sheet=="animation"){MusicAnalysisControls(s)}else{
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
 PlayerAction("Остановить и закрыть плеер",Icons.Default.Close){s.close();sheet="";onClose()}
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

@Composable private fun PlayerChip(label:String,icon:androidx.compose.ui.graphics.vector.ImageVector,enabled:Boolean=true,onClick:()->Unit){
    Button(onClick=onClick,enabled=enabled,shape=RoundedCornerShape(12.dp),
        contentPadding=PaddingValues(horizontal=12.dp,vertical=8.dp),
        colors=ButtonDefaults.buttonColors(containerColor=Color.White.copy(alpha=.16f),contentColor=Color.White)){
        Icon(icon,null,Modifier.size(20.dp))
        Spacer(Modifier.width(6.dp))
        Text(label,maxLines=1)
    }
}
