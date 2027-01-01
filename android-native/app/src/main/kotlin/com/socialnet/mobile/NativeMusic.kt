package com.socialnet.mobile

import android.content.Context
import android.media.MediaPlayer
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioFocusRequest
import android.media.audiofx.Equalizer

import android.graphics.BitmapFactory
import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.luminance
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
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
@Composable internal fun MiniPlayerAction(
 mini:Boolean,playing:Boolean,loading:Boolean,onNext:()->Unit,onClose:()->Unit
){
 if(mini && !playing && !loading){
  IconButton(onClick=onClose){Icon(Icons.Default.Close,"Закрыть плеер",Modifier.size(26.dp))}
 }else{
  IconButton(onClick=onNext,enabled=!loading){Icon(Icons.Default.SkipNext,stringResource(R.string.player_next),Modifier.size(28.dp))}
 }
}

@Composable fun MusicMini(api: SocialnetApi, s: MusicSession, onOpen: () -> Unit) {
    val track = s.current ?: return
    if (BuildConfig.DEBUG) MeasurePanel(MeasuredPanel.MINI)
    val colors = MaterialTheme.colorScheme
    val light = colors.surface.luminance() > .5f
    val motion = playerMotionAllowed(s.animationStyle)
    var artwork by remember(api, track.optString("id")) { mutableStateOf(DefaultMusicShade) }
    val shade by animateColorAsState(artwork, tween(if (motion) 560 else 0), label = "Обложка мини-плеера")
    val accent = musicAccent(shade, lightSurface = light)
    Surface(color = colors.surface) {
        Column {
            TrackConcertBanner(api, track)
            Surface(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                color = lerp(colors.surface, shade, if (light) .12f else .24f),
                contentColor = colors.onSurface,
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, accent.copy(alpha = .16f))
            ) {
                Column {
                    CompactPlayback(api, track, s, onOpen, mini = true, accent = accent,
                        motion = motion, onColor = { artwork = it })
                    if (s.duration > 0) {
                        key(track.optString("id")) {
                            Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 4.dp)) {
                                PlayerTimeline(s, musicAccent(artwork, lightSurface = light), compact = true)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable internal fun CompactPlayback(
    api: SocialnetApi, track: JSONObject, s: MusicSession, onOpen: () -> Unit, mini: Boolean = false,
    accent: Color = MaterialTheme.colorScheme.primary, motion: Boolean = false, onColor: (Color) -> Unit = {}
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 64.dp)
            .padding(start = if (mini) 9.dp else 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
            .clickable(onClickLabel = stringResource(if (mini) R.string.player_expand else R.string.player_back), onClick = onOpen)
            .heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            Cover(api, track, Modifier.size(44.dp), emitColor = mini, activeTrack = true, onColor = onColor)
            Column(Modifier.weight(1f).padding(start = 9.dp, end = 2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(track.optString("title"), Modifier.weight(1f, fill = false), style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (track.optBoolean("explicit")) Text(" E ", style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(start = 4.dp).border(1.dp, LocalContentColor.current.copy(alpha = .55f), RoundedCornerShape(3.dp)))
                }
                Text(track.optString("artist").trim('\uFEFF'), color = LocalContentColor.current.copy(alpha = .74f),
                    style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        IconButton(onClick = { s.toggleSaved() }, enabled = !s.saving) {
            Icon(if (s.saved) Icons.Default.CheckCircle else Icons.Default.AddCircleOutline,
                stringResource(if (s.saved) R.string.player_unsave else R.string.player_save_track),
                tint = if (mini && s.saved && !s.saving) accent else LocalContentColor.current)
        }
        IconButton(onClick = { s.toggle() }, enabled = !s.loading) {
            val ink = when {
                !mini -> LocalContentColor.current
                accent.luminance() > .18f -> Color.Black
                else -> Color.White
            }
            Box(Modifier.size(40.dp).background(if (mini) accent else Color.Transparent, CircleShape),
                contentAlignment = Alignment.Center) {
                if (s.loading) CircularProgressIndicator(Modifier.size(20.dp), color = ink, strokeWidth = 2.dp)
                else PlaybackGlyph(s.playing, motion, ink, Modifier.size(26.dp))
            }
        }
        MiniPlayerAction(mini, s.playing, s.loading, onNext = { s.next() }, onClose = { s.close() })
    }
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun MusicFull(api:SocialnetApi,s:MusicSession,onClose:()->Unit){
    if (BuildConfig.DEBUG) MeasurePanel(MeasuredPanel.PLAYER)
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
 var preview by remember(api,s.current){mutableStateOf<android.graphics.Bitmap?>(null)}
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
 var coverColor by remember(api, s.current?.optString("id")) { mutableStateOf(DefaultMusicShade) }
 val waveColor = musicAccent(coverColor)
 MaterialTheme(colorScheme=com.socialnet.mobile.theme.SocialDarkColors){
 val showPanel=sheet=="lyrics" || sheet=="queue"
 val panelTrack=s.current
 Dialog(onDismissRequest={if(showPanel || sheet=="cover")sheet="" else onClose()},properties=DialogProperties(usePlatformDefaultWidth=false)){
 if(sheet=="cover"){
  LargeMusicCover(api,panelTrack,coverColor,preview){sheet=""}
  return@Dialog
 }
 // Render the tabs inside the player window. A second modal can compete with
 // the full-screen dialog for focus, available height and insets.
 if(showPanel && panelTrack!=null){
  PlaybackSheet(api,s,panelTrack,coverColor,waveColor=waveColor,lyrics=sheet=="lyrics",
   select={sheet=if(it)"lyrics" else "queue"},savePlaylist={playlist=s.queue.toList()},dismiss={sheet=""})
  return@Dialog
 }
 val motion = playerMotionAllowed(s.animationStyle)
 val moving = motion && s.playing && !s.loading && sheet.isEmpty()
 val tint by animateColorAsState(coverColor, tween(if (motion) 650 else 0), label = "Цвет обложки")
 val shade = lerp(Color(0xFF14151D), tint, .58f)
 val accent = musicAccent(tint)
 Surface(Modifier.fillMaxSize(),color=Color.Black,contentColor=Color.White){
 Column(Modifier.fillMaxSize().then(if(sheet=="actions") Modifier.blur(10.dp) else Modifier)
     .then(musicBackdrop(shade, moving))
     .systemBarsPadding()){
 MusicPlayerHeader(s,onClose,{sheet="tv"}){s.current?.let{shareMusic(context,it)}}
 if(mixing)LinearProgressIndicator(Modifier.fillMaxWidth())
 BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()){
 val compact=maxHeight<570.dp
 val coverHeight=(maxHeight-(if(compact) 302.dp else 376.dp)).coerceAtLeast(128.dp)
 val gap=if(compact) 6.dp else 12.dp
 Column(Modifier.fillMaxSize().playerPullDown(onClose).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.SpaceEvenly){
 BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical=gap),contentAlignment=Alignment.Center){
 val side=minOf(maxWidth*.705f,coverHeight,480.dp)
 // Limit the viewport with the artwork, so wide screens still show just one neighbour per edge.
 val pagerWidth=minOf(maxWidth,side/.705f)
 val inset=(pagerWidth-side)/2
 // Each 86% neighbour leaves 7% of its width on either side. Keep 9% of the viewport visible.
 val spacing=(inset-side*.07f-pagerWidth*.09f).coerceAtLeast(0.dp)
 val pager=rememberPagerState(initialPage=s.index.coerceAtLeast(0),pageCount={s.queue.size})
 // Finish syncing external track changes before accepting a user swipe.
 LaunchedEffect(pager,s.index,s.queue){
  if(s.index !in s.queue.indices)return@LaunchedEffect
  if(pager.currentPage!=s.index)pager.animateScrollToPage(s.index)
  snapshotFlow{if(pager.isScrollInProgress)null else pager.settledPage}.collect{page->
   if(page!=null && page in s.queue.indices && page!=s.index)s.start(s.queue,page)
  }
 }
 HorizontalPager(
     state=pager,flingBehavior=PagerDefaults.flingBehavior(state=pager,snapPositionalThreshold=.28f),
     contentPadding=PaddingValues(horizontal=inset),pageSpacing=spacing,
     modifier=Modifier.width(pagerWidth).clipToBounds(),key={s.queue[it].optString("id")+it}
 ){page->
 val track=s.queue[page]
 Box(Modifier.graphicsLayer {
     val distance=kotlin.math.abs(pager.currentPage-page+pager.currentPageOffsetFraction).coerceAtMost(1f)
     val scale=1f-.14f*distance
     scaleX=scale
     scaleY=scale
     alpha=1f-.5f*distance
 }){
 Cover(api,track,Modifier.size(side).clip(RoundedCornerShape(24.dp)).clickable(onClickLabel=if(page==s.index)"Увеличить обложку" else "Включить трек"){
     if(page==s.index)sheet="cover" else mixScope.launch{pager.animateScrollToPage(page)}
 }, fit = true, animate = moving && page == s.index, emitColor = page == s.index,
    onLoaded = { preview = it }, onColor = { coverColor = it })
 if(page==s.index) CoverExpandButton(Modifier.align(Alignment.BottomEnd).padding(8.dp)){sheet="cover"}
 }
 }
 }
 Column(Modifier.widthIn(max = 620.dp).fillMaxWidth().align(Alignment.CenterHorizontally)
     .padding(horizontal = if (compact) 14.dp else 20.dp)) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 8.dp)) {
            Text(s.current?.optString("title").orEmpty(), fontSize = if (compact) 21.sp else 24.sp,
                lineHeight = 29.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(credit, modifier = Modifier.clickable(enabled = names.isNotEmpty(), onClickLabel = artistLabel) { showArtist() }
                .padding(vertical = 4.dp), color = Color.White.copy(alpha = .72f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        IconButton(onClick = { s.toggleSaved() }, enabled = !s.saving) {
            Icon(if (s.saved) Icons.Default.CheckCircle else Icons.Default.AddCircleOutline,
                stringResource(if (s.saved) R.string.player_unsave else R.string.player_save_track),
                Modifier.size(29.dp), tint = if (s.saved && !s.saving) accent else LocalContentColor.current)
        }
        IconButton(onClick = { sheet="actions" }) {
            Icon(Icons.Default.MoreHoriz, stringResource(R.string.player_actions), Modifier.size(28.dp))
        }
    }
    if (s.loading) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (s.error.isNotBlank()) {
        Text(s.error, color = Color(0xFFFFB4AB), maxLines = 2)
        TextButton(onClick = { s.retry() }) { Text(stringResource(R.string.player_retry)) }
    }
    key(s.current?.optString("id")) {
        PlayerTimeline(s, waveColor)
    }
    MusicAnalysisSummary(s)
    PlayerTransport(s, compact, accent, motion)
    s.current?.let { t ->
        val stored = s.downloaded(t)
        val transfer = s.downloadState(t)
        PlayerShortcuts(feedback, stored, transfer, !s.downloadsBusy, !mixing,
            animation = { sheet = "animation" },
            download = { if (stored) removeOffline = t else s.download(t) },
            playlist = { playlist = listOf(t) },
            mix = { makeMix(t) })
    }
 }
 }
 }
 Surface(color=lerp(Color(0xFF21222A),shade,.30f),contentColor=Color.White,shape=RoundedCornerShape(topStart=20.dp,topEnd=20.dp)){
     Column(horizontalAlignment=Alignment.CenterHorizontally){
         Box(Modifier.fillMaxWidth().height(20.dp).playerSwipe(up=true){sheet="queue"}
             .clickable(onClickLabel="Открыть очередь"){sheet="queue"},contentAlignment=Alignment.Center){
             Box(Modifier.size(36.dp,4.dp).background(Color.White.copy(.24f),RoundedCornerShape(2.dp)))
         }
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
 if(sheet=="tv"){
  val target=s.current?.let { track -> tvMedia(BuildConfig.SERVER_URL,track.optString("url"),track.optString("title"),track.optString("artist"))?.takeIf { it.music } }
  val tvQueue=remember(s.queue){s.queue.mapNotNull{track->tvMedia(BuildConfig.SERVER_URL,track.optString("url"),track.optString("title"),track.optString("artist"))?.takeIf{it.music}}.takeIf{it.size==s.queue.size}.orEmpty()}
  TvOutput(target,audio=true,queue=tvQueue,index=s.index,position={tvStart(s.positionMs,s.duration.toLong())},pause={s.pause()},resume={s.seek(it);s.resume()}){sheet=""}
 }else if(sheet=="artists") {
  val track=s.current
  if(track!=null && names.isNotEmpty()) PlayerArtists(api,s,track,dismiss={sheet=""}){name->sheet="";artistPage=name}
  else LaunchedEffect(Unit){sheet=""}
 }else if(showPanel || sheet=="cover"){
  if(panelTrack==null)LaunchedEffect(Unit){sheet=""}
 }else if(sheet=="actions"||sheet=="album"){
  val track=s.current
  if(track==null)LaunchedEffect(Unit){sheet=""}
  else if(sheet=="album")AlbumSheet(api,s,track){sheet=""}
  else TrackActions(api,s,track,feedback,names.size,openArtist=::showArtist,
   mix={sheet="";makeMix(track)},playlist={playlist=listOf(track);sheet=""},navigate={sheet=it})
 }else if(sheet.isNotBlank())ModalBottomSheet(onDismissRequest={sheet=""},containerColor=Color(0xFF1D2020),contentColor=Color.White){
  Column(Modifier.fillMaxWidth().padding(20.dp).verticalScroll(rememberScrollState())){
   Text(when(sheet){"animation"->"Анимация";"equalizer"->"Эквалайзер";else->"Настройки воспроизведения"},style=MaterialTheme.typography.headlineSmall)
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
 Text("Кнопка на экране блокировки", style=MaterialTheme.typography.titleMedium)
 PlayerChips(lockButtons,s.lockAction,s::changeLockAction)
 Text("Расположение кнопок зависит от версии Android и устройства.",style=MaterialTheme.typography.bodySmall)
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

@Composable internal fun CoverExpandButton(modifier:Modifier=Modifier, onClick:()->Unit){
 FilledIconButton(onClick=onClick,modifier=modifier.size(48.dp),
  colors=IconButtonDefaults.filledIconButtonColors(containerColor=Color.Black.copy(alpha=.58f),contentColor=Color.White)){
  Icon(Icons.Default.OpenInFull,"Смотреть обложку")
 }
}

@Composable internal fun LargeMusicCover(api:SocialnetApi,track:JSONObject?,color:Color,preview:android.graphics.Bitmap?,onClose:()->Unit){
  Surface(Modifier.fillMaxSize(),color=Color(0xFF101218),contentColor=Color.White){
   Column(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(color,Color(0xFF101218)))).systemBarsPadding()){
    Row(Modifier.fillMaxWidth().padding(horizontal=8.dp),verticalAlignment=Alignment.CenterVertically){
     IconButton(onClick=onClose){Icon(Icons.Default.Close,"Закрыть обложку")}
     Text("Обложка трека",style=MaterialTheme.typography.titleMedium)
    }
    BoxWithConstraints(Modifier.fillMaxWidth().weight(1f).padding(12.dp),contentAlignment=Alignment.Center){
     val side=minOf(maxWidth,maxHeight,720.dp).coerceAtLeast(1.dp)
     Cover(api,track,Modifier.size(side),fit=true,original=true,emitColor=false,preview=preview)
    }
    Column(Modifier.fillMaxWidth().padding(horizontal=24.dp,vertical=16.dp),horizontalAlignment=Alignment.CenterHorizontally){
     Text(track?.optString("title").orEmpty(),style=MaterialTheme.typography.titleLarge,maxLines=2,overflow=TextOverflow.Ellipsis)
     Text(track?.optString("artist").orEmpty().trim('\uFEFF'),style=MaterialTheme.typography.bodyMedium,color=Color.White.copy(alpha=.7f),maxLines=1,overflow=TextOverflow.Ellipsis)
    }
   }
  }
}









@Composable private fun PlayerAction(label:String,icon:androidx.compose.ui.graphics.vector.ImageVector,enabled:Boolean=true,onClick:()->Unit){
 TextButton(onClick=onClick,enabled=enabled,modifier=Modifier.fillMaxWidth().heightIn(min=56.dp),colors=ButtonDefaults.textButtonColors(contentColor=Color.White)){
 Icon(icon,null,Modifier.size(24.dp));Spacer(Modifier.width(16.dp));Text(label,Modifier.weight(1f),style=MaterialTheme.typography.bodyLarge)
 }
}
