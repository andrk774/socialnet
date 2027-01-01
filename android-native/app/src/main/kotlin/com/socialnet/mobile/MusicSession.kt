package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.media.*
import android.media.audiofx.Equalizer
import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.compose.runtime.*
import kotlinx.coroutines.*
import org.json.JSONObject

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class MusicSession private constructor(private val context:Context){
 companion object {
  private var instance:MusicSession?=null
  fun get(context:Context):MusicSession=instance?:MusicSession(context.applicationContext).also{instance=it}
 }
 private val api get()=MobileSync.get(context).api
 private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
 var queueTitle by mutableStateOf("");private set
 var queue by mutableStateOf(listOf<JSONObject>());private set
 var index by mutableStateOf(0);private set
 val current get()=queue.getOrNull(index)
 var playing by mutableStateOf(false);private set
 var loading by mutableStateOf(false);private set
 var elapsed by mutableStateOf(0);private set
 var duration by mutableStateOf(0);private set
 var error by mutableStateOf("");private set
 private val shuffledPlayed=mutableSetOf<String>()
 private var radioPool = emptyList<JSONObject>()
 var radioActive by mutableStateOf(false)
  private set
 fun stopRadio() {
  radioPool = emptyList()
  radioActive = false
 }
 fun startRadio(pool: List<JSONObject>) {
  val candidates = pool.distinctBy { it.optString("id") }.filter { it.optString("id").isNotBlank() }
  val batch = radioBatch(candidates.shuffled(),emptyList(),{ it.optString("id") },{ it.optString("artist").lowercase().trim() })
  if (batch.isEmpty()) return
  shuffle=false; repeat=false; repeatAll=false
  start(batch,0,source="Непрерывный микс")
  radioPool=candidates
  radioActive=true
  extendRadio()
 }
 private fun extendRadio() {
  if (!radioActive || queue.size-index>3) return
  val batch = radioBatch(radioPool.shuffled(),queue,{ it.optString("id") },{ it.optString("artist").lowercase().trim() })
  if (batch.isEmpty()) { stopRadio();return }
  val trim=(index-40).coerceAtLeast(0)
  queue=queue.drop(trim)+batch
  index-=trim
  shuffledPlayed.clear()
  persistQueue(true)
  changed?.invoke()
 }
 private var selectionEpoch=0L
 private var pendingSeek=0
 private var startPaused=false
 private var hosted=false
 private var authorizationRetried=false
 private val transport=MusicTransport(context)
 internal var playRequested=false;private set
 internal var playbackFailure:PlaybackException?=null;private set
 internal val positionMs get()=player?.currentPosition?.coerceAtLeast(0)?:elapsed.toLong()
 internal val bufferedPositionMs get()=player?.bufferedPosition?.coerceAtLeast(0)?:positionMs
 internal val engineState get()=when{queue.isEmpty()||playbackFailure!=null->Player.STATE_IDLE;loading->Player.STATE_BUFFERING;else->player?.playbackState?:Player.STATE_IDLE}
 internal fun attachHost(){hosted=true}
 internal fun releaseController(){transport.disconnect()}
 internal fun detachHost(){
  hosted=false;transport.disconnect();selectionEpoch++
  elapsed=positionMs.coerceAtMost(Int.MAX_VALUE.toLong()).toInt();pendingSeek=elapsed
  if(queue.isNotEmpty())persistQueue(true)
  job?.cancel();releasePlayer();loading=false;playRequested=false;sleepAt=0
  // Keep the paused queue visible when Android releases the idle service.
 }
 private var lastPersist=0L
 var shuffle by mutableStateOf(false)
 fun changeShuffle(value:Boolean){stopRadio();shuffle=value;shuffledPlayed.clear();current?.optString("id")?.let{shuffledPlayed.add(it)};cancelIncoming();persistQueue(true);changed?.invoke()}
 private fun persistQueue(force:Boolean=false){
  val owner=offline?.owner?:return
  val now=android.os.SystemClock.elapsedRealtime();if(!force&&now-lastPersist<5000)return;lastPersist=now
  val key="resume-$owner"
  if(queue.isEmpty()){prefs.edit().remove(key).apply();return}
  val start=(index-50).coerceAtLeast(0);val window=queue.drop(start).take(200)
  val ids=org.json.JSONArray();window.forEach{ids.put(it.optString("id"))}
  prefs.edit().putString(key,JSONObject().put("ids",ids).put("source",queueTitle).put("index",index-start).put("elapsed",elapsed).put("shuffle",shuffle).put("repeat",repeat).put("repeatAll",repeatAll).toString()).apply()
 }
 private suspend fun restoreQueue(owner:Long){
  if(queue.isNotEmpty())return
  val epoch=selectionEpoch
  val saved=runCatching{JSONObject(prefs.getString("resume-$owner",null)?:return)}.getOrNull()?:return
  val ids=saved.optJSONArray("ids")?:return;if(ids.length()>200)return
  val local=downloads+cachedTracks;val restored=mutableListOf<JSONObject>();var selected=0;var found=false
  for(i in 0 until ids.length()){
   val id=ids.optString(i);if(!id.matches(Regex("[a-zA-Z0-9_-]{1,100}")))continue
   val track=local.firstOrNull{it.optString("id")==id}?:try{api.request("/tracks/$id")}catch(e:CancellationException){throw e}catch(_:Exception){null}
   if(selectionEpoch!=epoch||offline?.owner!=owner||queue.isNotEmpty())return
   if(track!=null){if(i==saved.optInt("index")){selected=restored.size;found=true};restored.add(track)}
  }
  if(restored.isEmpty())return
  queueTitle=saved.optString("source").take(180);queue=restored;index=selected;shuffle=saved.optBoolean("shuffle");repeat=saved.optBoolean("repeat");repeatAll=saved.optBoolean("repeatAll")
  shuffledPlayed.clear();queue.take(index+1).forEach{shuffledPlayed.add(it.optString("id"))}
  pendingSeek=if(found)saved.optInt("elapsed").coerceAtLeast(0)else 0
  // Restoring the library never starts audio or a foreground service on its own.
  startPaused=true;loading=false;playRequested=false;elapsed=pendingSeek;error="";changed?.invoke()
 }
 fun retry(){if(current==null||loading)return;pendingSeek=elapsed;startPaused=false;authorizationRetried=false;error="";releasePlayer();playbackFailure=null;playRequested=true;loading=true;service("load")}

 var repeat by mutableStateOf(false)
 var repeatAll by mutableStateOf(false);private set
 fun cycleRepeat(){setRepeatMode(when{repeat->Player.REPEAT_MODE_OFF;repeatAll->Player.REPEAT_MODE_ONE;else->Player.REPEAT_MODE_ALL})}
 internal fun setRepeatMode(mode:Int){stopRadio();repeat=mode==Player.REPEAT_MODE_ONE;repeatAll=mode==Player.REPEAT_MODE_ALL;cancelIncoming();persistQueue(true);changed?.invoke()}
 var volume by mutableStateOf(1f);private set
 private val prefs=context.getSharedPreferences("music-player",Context.MODE_PRIVATE)
 var eqRequested by mutableStateOf(prefs.getBoolean("eq-enabled",false));private set
 var eqMode by mutableStateOf(MusicEqualizer.validMode(prefs.getString("eq-mode","flat")));private set
 private var eqCustom=MusicEqualizer.decodeCustom(prefs.getString("eq-custom",null))
 internal val equalizerCurve get()=bands.ifEmpty { MusicEqualizer.curve(eqMode,eqCustom) }
 var eqEnabled by mutableStateOf(false);private set
 var eqStatus by mutableStateOf("");private set
 var eqMinimum by mutableStateOf(-1500);private set
 var eqMaximum by mutableStateOf(1500);private set
 var bands by mutableStateOf(listOf<Pair<Int,Int>>());private set
 var sleepAt by mutableStateOf(0L);private set
 var saving by mutableStateOf(false);private set
 private var savedOverrides by mutableStateOf(mapOf<String,Boolean>())
 val saved get()=current?.let{savedOverrides[it.optString("id")]?:it.optBoolean("in_my_music",true)}?:false
 fun toggleSaved(){val track=current?:return;if(saving)return;val id=track.getString("id");val wasSaved=saved;saving=true;scope.launch{try{if(wasSaved)api.update("/tracks/$id/my-music",JSONObject(),"DELETE")else api.request("/tracks/$id/my-music",JSONObject());savedOverrides=savedOverrides+(id to !wasSaved)}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Не удалось изменить медиатеку"}finally{saving=false}}}
 var analysisEnabled by mutableStateOf(prefs.getBoolean("analysis-enabled",false));private set
 var coverMotion by mutableStateOf(coverMode(prefs.getString("cover-motion",null)));private set
 fun changeCoverMotion(value:String){
  coverMotion=coverMode(value)
  prefs.edit().putString("cover-motion",coverMotion).apply()
 }
 var lockAction by mutableStateOf(lockButton(prefs.getString("music-action",null)));private set
 fun changeLockAction(value:String){
  lockAction=lockButton(value)
  prefs.edit().putString("music-action",lockAction).apply()
  changed?.invoke()
 }
 var animationStyle by mutableStateOf(playerStyle(prefs.getString("animation-style",null)));private set
 fun changeAnimationStyle(value:String){if(value !in playerStyles)return;animationStyle=value;prefs.edit().putString("animation-style",value).apply();changeSpectrumMode(value=="spectrum")}
 var spectrumMode by mutableStateOf(prefs.getBoolean("spectrum-mode",false));private set
 var waveAmplitude by mutableStateOf(prefs.getFloat("wave-amplitude",1f).coerceIn(0f,2f));private set
 var waveFrequency by mutableStateOf(prefs.getFloat("wave-frequency",1f).coerceIn(.5f,3f));private set
 var showWaveMarker by mutableStateOf(prefs.getBoolean("wave-marker",true));private set
 fun changeWaveMarker(value:Boolean){showWaveMarker=value;prefs.edit().putBoolean("wave-marker",value).apply()}
 var hapticSeek by mutableStateOf(prefs.getBoolean("haptic-seek",true));private set
 fun changeWaveFrequency(value:Float){waveFrequency=if(value.isFinite())value.coerceIn(.5f,3f)else 1f;prefs.edit().putFloat("wave-frequency",waveFrequency).apply()}
 fun changeHapticSeek(value:Boolean){hapticSeek=value;prefs.edit().putBoolean("haptic-seek",value).apply()}
 var bassSensitivity by mutableStateOf(prefs.getFloat("bass-sensitivity",1f).coerceIn(.5f,3f));private set
 var spectrum by mutableStateOf(MusicSpectrum());private set
 var analysisStatus by mutableStateOf("");private set
 private var analysisVisible=false
 private val analysis=MusicAudioAnalysis(context,scope){frame,status->spectrum=frame;analysisStatus=status}
 fun setAnalysisVisible(visible:Boolean){analysisVisible=visible;syncAnalysis()}
 fun enableAnalysis(enabled:Boolean){analysisEnabled=enabled;prefs.edit().putBoolean("analysis-enabled",enabled).apply();syncAnalysis()}
 fun changeSpectrumMode(value:Boolean){spectrumMode=value;prefs.edit().putBoolean("spectrum-mode",value).apply()}
 fun changeWaveAmplitude(value:Float){waveAmplitude=if(value.isFinite())value.coerceIn(0f,2f)else 1f;prefs.edit().putFloat("wave-amplitude",waveAmplitude).apply()}
 fun changeBassSensitivity(value:Float){bassSensitivity=if(value.isFinite())value.coerceIn(.5f,3f)else 1f;prefs.edit().putFloat("bass-sensitivity",bassSensitivity).apply()}
 private fun syncAnalysis(){
  if(analysisEnabled&&analysisVisible&&playing&&!loading){
   analysis.start(player?.audioSessionId?:0)
   return
  }
  // stop() clears the analyzer. Preserve the displayed frame only for a pause.
  // Seeking and changing tracks call stop() directly, clearing the old frame first.
  val frozen=pausedSpectrum(analysisEnabled,playing,spectrum)
  analysis.stop(if(analysisEnabled&&!playing)"Анализ приостановлен"else "")
  if(frozen!=null)spectrum=frozen
 }
 var cacheEnabled by mutableStateOf(prefs.getBoolean("cache-enabled",true));private set
 var cacheLimitMb by mutableStateOf(prefs.getInt("cache-limit",512));private set
 var cacheBytes by mutableStateOf(0L);private set
 var cachedTracks by mutableStateOf(listOf<JSONObject>());private set
 var cacheStatus by mutableStateOf("");private set
 private var audioCache:AudioCache?=null
 private var cacheJob:Job?=null
 private suspend fun refreshCache(){val store=audioCache;val snapshot=withContext(Dispatchers.IO){Pair(store?.bytes()?:0L,store?.tracks()?:emptyList())};if(store===audioCache){cacheBytes=snapshot.first;cachedTracks=snapshot.second}}
 fun changeCacheEnabled(value:Boolean){cacheEnabled=value;prefs.edit().putBoolean("cache-enabled",value).apply();if(!value){cacheJob?.cancel();cacheStatus=""}else current?.let{cacheTrack(it)}}
 fun maximumCacheLimitMb():Int=(cacheBudget(android.os.StatFs(context.filesDir.absolutePath).availableBytes,cacheBytes,Long.MAX_VALUE)/1048576L).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
 fun setCacheLimit(value:Int){require(value>=128){"Минимальный лимит — 128 МБ"};require(value<=maximumCacheLimitMb()){ "Недостаточно свободного места для выбранного лимита" };cacheLimitMb=value;prefs.edit().putInt("cache-limit",cacheLimitMb).apply();val previous=cacheJob;cacheJob=scope.launch{previous?.cancelAndJoin();withContext(Dispatchers.IO){audioCache?.trim(cacheLimitMb*1048576L)};refreshCache()}}
 fun clearCache(){val previous=cacheJob;cacheJob=scope.launch{previous?.cancelAndJoin();withContext(Dispatchers.IO){audioCache?.clear()};cacheStatus="";refreshCache()}}
 private fun cacheTrack(track:JSONObject){
  if(!cacheEnabled||downloaded(track)||isHls(track))return
  val store=audioCache?:return;val account=offline?.owner?:return;val previous=cacheJob
  cacheJob=scope.launch{previous?.cancelAndJoin();try{delay(5000);if(!cacheEnabled||store!==audioCache)return@launch;cacheStatus="Сохраняется кэш";withContext(Dispatchers.IO){store.save(track,cacheLimitMb*1048576L){file->api.downloadAudio(track.getString("url"),file){};check(MobileSync.get(context).cached().optJSONObject("user")?.optLong("id")==account)}};refreshCache();cacheStatus=""}catch(e:CancellationException){throw e}catch(_:Exception){cacheStatus="Кэш трека не сохранён"}}
 }
 var crossfade by mutableStateOf(prefs.getInt("crossfade",0));private set
 var offline by mutableStateOf<OfflineMusic?>(null);private set
 var downloads by mutableStateOf(listOf<JSONObject>());private set
 var downloadRows by mutableStateOf(listOf<MusicDownload>());private set
 private var downloadInfos=listOf<androidx.work.WorkInfo>()
 var downloadsBusy by mutableStateOf(false);private set
 var downloadNotice by mutableStateOf("");private set
 var wifiDownloads by mutableStateOf(false);private set
 private var player:ExoPlayer?=null
 private var incoming:ExoPlayer?=null
 private var incomingReady=false
 private var incomingIndex=-1
 private var fadeStarted=false
 private var fadeFraction=0f
 private var attempted=false
 private var eq:Equalizer?=null
 private var job:Job?=null
 private var preload:Job?=null
 var changed:(()->Unit)?=null
 private val audio=context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
 private val attributes=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
 private val focus=AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attributes).setOnAudioFocusChangeListener{if(it<0)pausePlayback()}.build()
 init{scope.launch{androidx.work.WorkManager.getInstance(context).getWorkInfosByTagFlow("music-download").collect{infos->downloadInfos=infos;refreshDownloads()}}}

 suspend fun activate(){
  val id=MobileSync.get(context).cached().optJSONObject("user")?.optLong("id")?:0
  if(id<=0)return
  if(offline?.owner!=id){
   MusicDownloadNotifications.clearOtherAccounts(context,id)
   if(offline!=null)close(preserveResume=true)
   cacheJob?.cancelAndJoin();offline=OfflineMusic(context,id)
   audioCache=AudioCache(java.io.File(context.filesDir,"audio-cache/$id"))
   val cache=audioCache
   withContext(Dispatchers.IO){cache?.maintain(cacheLimitMb*1048576L)}
   refreshDownloads();refreshCache()
  }
  if(queue.isEmpty()&&!loading)restoreQueue(id)
 }
 suspend fun refreshDownloads(){val store=offline;val snapshot=withContext(Dispatchers.IO){Pair(store?.tracks()?:emptyList(),store?.rows(downloadInfos)?:emptyList())};if(store===offline){downloads=snapshot.first;downloadRows=snapshot.second;wifiDownloads=store?.wifiOnly?:false}}
 fun downloaded(t:JSONObject)=downloads.any{it.optString("id")==t.optString("id")}
 fun downloadState(t:JSONObject)=downloadRows.firstOrNull{it.track.optString("id")==t.optString("id")}?.let{if(it.active)if(it.state=="Скачивается")"${it.percent.coerceIn(0,99)}%"else it.state else if(it.paused)"На паузе" else if(it.bytes==0L)"Повторить"else ""}.orEmpty()
 fun download(t:JSONObject)=downloadMany(listOf(t))
 fun downloadMany(tracks:List<JSONObject>){downloadAction{store->
  var queued=0
  var existing=0
  for(track in tracks.distinctBy{it.optString("id")}){
   check(offline===store){"Аккаунт изменился"}
   when {
    store.enqueue(track) -> queued++
    else -> existing++
   }
  }
  downloadNotice=buildList {
   if(queued>0)add(context.getString(R.string.library_queued,queued))
   if(existing>0)add(context.getString(R.string.library_existing,existing))
  }.joinToString("\n")
 }}
 private fun downloadAction(block:suspend(OfflineMusic)->Unit){val store=offline?:run{downloadNotice=context.getString(R.string.library_unavailable);return};if(downloadsBusy)return;downloadsBusy=true;downloadNotice="";scope.launch{try{block(store)}catch(e:CancellationException){throw e}catch(e:Exception){downloadNotice=e.message?:"Не удалось выполнить действие"}finally{try{refreshDownloads()}finally{downloadsBusy=false}}}}
 fun libraryRemoved(ids:Set<String>){savedOverrides=savedOverrides+ids.associateWith{false}}
 fun removeDownload(t:JSONObject)=downloadAction{it.remove(t)}
 fun cancelDownload(t:JSONObject)=downloadAction{it.cancel(t)}
 fun cancelDownloads()=downloadAction{store->downloadRows.filter{it.active||it.paused}.forEach{store.cancel(it.track)}}
 fun pauseDownloads(rows:List<MusicDownload>)=downloadAction{store->
  rows.filter{it.active}.forEach{check(offline===store);store.pause(it.track,notify=rows.size==1)}
 }
 fun resumeDownloads(rows:List<MusicDownload>)=downloadAction{store->
  rows.filter{it.paused}.forEach{check(offline===store);store.resume(it.track)}
 }
 fun prioritizeDownload(track:JSONObject)=downloadAction{it.prioritize(track)}
 fun dismissUnfinished(tracks:List<JSONObject>)=downloadAction{store->tracks.forEach{store.dismissUnfinished(it)}}
 fun removeDownloads(tracks:List<JSONObject>)=downloadAction{store->tracks.forEach{store.remove(it)}}
 fun changeWifiDownloads(value:Boolean)=downloadAction{it.setWifiOnly(value)}
 private var fragmentEnd=0
 fun openShared(track:JSONObject,clip:Pair<Int,Int>?=null){
  stopRadio();selectionEpoch++;releasePlayer();job?.cancel();queueTitle=context.getString(R.string.player_shared_track);queue=listOf(track);index=0;elapsed=(clip?.first?:0)*1000;pendingSeek=elapsed;fragmentEnd=(clip?.second?:0)*1000;duration=track.optInt("duration_sec")*1000
  startPaused=true;playRequested=false;loading=false;error="";playbackFailure=null;shuffle=false;repeat=false;repeatAll=false
  persistQueue(true);changed?.invoke()
 }
 fun changeCrossfade(seconds:Int){crossfade=seconds.coerceIn(0,12);prefs.edit().putInt("crossfade",crossfade).apply();cancelIncoming()}

 fun pause(){if(!transport.send(Player.COMMAND_PLAY_PAUSE){it.pause()})pausePlayback()}
 internal fun pausePlayback(){
  playRequested=false;player?.pause();incoming?.pause();playing=false
  elapsed=positionMs.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
  persistQueue(true);syncAnalysis();audio.abandonAudioFocusRequest(focus);changed?.invoke()
 }
 fun toggle(){if(playRequested||playing)pause()else resume()}
 fun resume(){if(!transport.send(Player.COMMAND_PLAY_PAUSE){it.play()})resumePlayback()}
 internal fun resumePlayback(){
  if(current==null)return
  playRequested=true;startPaused=false
  if(!hosted){service("play");return}
  if(player==null||playbackFailure!=null){playbackFailure=null;error="";load();return}
  if(audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED){
   player?.let{if(it.playbackState==Player.STATE_ENDED)it.seekTo(0);it.play()}
   if(fadeStarted)incoming?.play()
  }else{playRequested=false;error="Другое приложение использует звук"}
  changed?.invoke()
 }
 internal fun preparePlayback(){if(current!=null&&player==null){if(hosted)load()else service("prepare")}}
 private fun service(action:String){
  try{context.startForegroundService(MusicPlaybackService.playbackIntent(context,action));transport.connect()}
  catch(e:Exception){error="Не удалось запустить фоновый плеер";loading=false;playRequested=false;changed?.invoke()}
 }
 fun start(list:List<JSONObject>,position:Int,preserveHistory:Boolean=false,source:String=if(list===queue)queueTitle else "",resumeMs:Int=0,autoplay:Boolean=true){
  if(position !in list.indices)return
  if(list !== queue) stopRadio()
  fragmentEnd=0;selectionEpoch++;pendingSeek=resumeMs.coerceAtLeast(0);startPaused=!autoplay;authorizationRetried=false
  if(!preserveHistory)shuffledPlayed.clear()
  shuffledPlayed.add(list[position].optString("id"));job?.cancel();releasePlayer()
  queueTitle=source.trim().take(180);queue=list.toList();index=position;loading=true;playRequested=autoplay;playbackFailure=null
  error="";elapsed=pendingSeek;duration=0;extendRadio();persistQueue(true);changed?.invoke()
  if(hosted)load()else service("load")
 }
 internal fun useTrackMix(seed:JSONObject,mix:List<JSONObject>){
  if(current!==seed||mix.firstOrNull()!==seed||mix.size<2)return
  cancelIncoming()
  queueTitle=context.getString(R.string.player_seed_mix,seed.optString("title")).take(180)
  stopRadio();queue=mix;index=0;shuffledPlayed.clear();shuffledPlayed.add(seed.optString("id"))
  persistQueue(true);changed?.invoke()
 }
 internal fun load(){
  check(hosted){"Playback must be owned by MusicPlaybackService"}
  job?.cancel();releasePlayer();loading=true;playbackFailure=null;error="";changed?.invoke()
  val epoch=selectionEpoch
  job=scope.launch{
   try{
    activate();val t=current?:run{loading=false;changed?.invoke();return@launch}
    val p=create(t)
    if(epoch!=selectionEpoch||!hosted){p.release();return@launch}
    player=p;watch(p);p.prepare()
   }catch(e:CancellationException){throw e}
   catch(e:Exception){if(epoch==selectionEpoch){failPlayback("Не удалось загрузить аудио",e)}}
  }
 }
 private fun failPlayback(message:String,cause:Exception){
  loading=false;playRequested=false;playing=false;error=message
  playbackFailure=PlaybackException(message,cause,PlaybackException.ERROR_CODE_IO_UNSPECIFIED)
  player?.pause();cancelIncoming();analysis.stop();audio.abandonAudioFocusRequest(focus);changed?.invoke()
 }
 private fun isHls(track:JSONObject)=isMusicStream(track.optString("url"),track.optString("mime"))
 private suspend fun create(track:JSONObject):ExoPlayer{
  val local=withContext(Dispatchers.IO){offline?.audio(track)?:audioCache?.audio(track)}
  val url=track.getString("url")
  val path=if(local==null)api.mediaPath(url)else ""
  val headers=if(local==null)api.mediaHeaders(url)else emptyMap()
  currentCoroutineContext().ensureActive()
  // Preserve the app's proxy/TLS rules. HLS child URLs cannot leak bearer credentials
  // to a different origin; redirects remain disabled as in SocialnetApi.
  val client=api.networkClient().newBuilder().callTimeout(java.time.Duration.ZERO)
   .readTimeout(java.time.Duration.ofSeconds(30))
   .apply { interceptors().add(0,okhttp3.Interceptor { chain->
    try{api.mediaPath(chain.request().url.toString())}catch(e:IllegalArgumentException){throw java.io.IOException("Недопустимый адрес аудио",e)}
    chain.proceed(chain.request())
   }) }.build()
  val http=OkHttpDataSource.Factory(client).setDefaultRequestProperties(headers)
  val p=ExoPlayer.Builder(context)
   .setMediaSourceFactory(DefaultMediaSourceFactory(DefaultDataSource.Factory(context,http))
    .setLoadErrorHandlingPolicy(object:androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy(){
     override fun getRetryDelayMsFor(info:androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy.LoadErrorInfo):Long {
      val status=generateSequence<Throwable>(info.exception){it.cause}
       .filterIsInstance<androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException>().firstOrNull()?.responseCode
      // Refresh 401 once in watch(); replaying an expired credential cannot repair it.
      if(status in listOf(401,403,404,410))return C.TIME_UNSET
      return super.getRetryDelayMsFor(info)
     }
    }))
   .setAudioAttributes(androidx.media3.common.AudioAttributes.Builder()
    .setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),false)
   .setWakeMode(C.WAKE_MODE_NETWORK).build()
  try{
   val item=MediaItem.Builder().setMediaId(track.optString("id"))
    .setUri(if(local!=null)Uri.fromFile(local)else Uri.parse(BuildConfig.SERVER_URL.trimEnd('/')+path))
   if(local?.extension=="m3u8" || (local==null&&isHls(track)))item.setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
   p.setMediaItem(item.build());p.volume=volume;return p
  }catch(e:Exception){p.release();throw e}
 }
 private fun watch(p:ExoPlayer){
  var prepared=false
  p.addListener(object:Player.Listener{
   override fun onPlaybackStateChanged(state:Int){
    if(incoming===p){if(state==Player.STATE_READY)incomingReady=true;return}
    if(player!==p)return
    loading=state==Player.STATE_BUFFERING
    if(state==Player.STATE_READY){
     duration=p.duration.takeIf{it!=C.TIME_UNSET&&it>0}?.coerceAtMost(Int.MAX_VALUE.toLong())?.toInt()?:0
     if(!prepared){prepared=true;p.volume=volume;attachEqualizer(p)
      if(pendingSeek>0){elapsed=pendingSeek.coerceIn(0,(duration-1).coerceAtLeast(0));p.seekTo(elapsed.toLong());pendingSeek=0}
      if(playRequested&&!startPaused)resumePlayback()else{startPaused=false;playRequested=false}
      current?.let{cacheTrack(it)}
     }
    }
    if(state==Player.STATE_ENDED){
     if(sleepAt == -1L){sleepAt=0L;pausePlayback()}
     else if(fadeStarted&&incomingReady)promote()
     else if(repeat&&playRequested){p.seekTo(0);p.play()}
     else if(playRequested)nextPlayback()
    }
    syncAnalysis();changed?.invoke()
   }
   override fun onIsPlayingChanged(isPlaying:Boolean){if(player===p){playing=isPlaying;syncAnalysis();changed?.invoke()}}
   override fun onAudioSessionIdChanged(audioSessionId:Int){if(player===p){attachEqualizer(p);syncAnalysis()}}
   override fun onPlayerError(failure:PlaybackException){
    if(incoming===p){cancelIncoming();attempted=true;return}
    if(player!==p)return
    val unauthorized=generateSequence<Throwable>(failure){it.cause}.any{it is androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException&&it.responseCode==401}
    if(unauthorized&&!authorizationRetried){
     authorizationRetried=true;val epoch=selectionEpoch;val track=current;val owner=offline?.owner
     if(track!=null){job=scope.launch{
      try{api.mediaHeaders(track.getString("url"),forceRefresh=true)
       if(epoch==selectionEpoch&&player===p&&offline?.owner==owner){pendingSeek=elapsed;load()}
      }catch(e:CancellationException){throw e}catch(e:Exception){if(epoch==selectionEpoch)failPlayback("Не удалось обновить доступ к аудио",e)}
     };return}
    }
    failPlayback("Не удалось воспроизвести трек. Проверьте соединение и повторите.",failure)
   }
  })
 }
 private fun nextIndex():Int{
  if(queue.isEmpty())return -1
  if(!shuffle)return followingTrackIndex(queue.size,index,repeatAll)
  var candidates=unplayedTrackIndices(queue.map{it.optString("id")},index,shuffledPlayed)
  if(candidates.isEmpty()&&repeatAll){shuffledPlayed.clear();current?.optString("id")?.let{shuffledPlayed.add(it)};candidates=unplayedTrackIndices(queue.map{it.optString("id")},index,shuffledPlayed);if(candidates.isEmpty())return index}
  return candidates.randomOrNull()?:-1
 }
 fun next(){if(!transport.send(Player.COMMAND_SEEK_TO_NEXT){it.seekToNext()})nextPlayback()}
 internal fun nextPlayback(){val n=if(incomingIndex>=0)incomingIndex else nextIndex();if(n>=0)start(queue,n,true,autoplay=playRequested)else pausePlayback()}
 fun enqueue(track:JSONObject,next:Boolean=false){if(queue.isEmpty()){start(listOf(track),0);return};cancelIncoming();val list=queue.toMutableList();list.add(if(next)index+1 else list.size,track);queue=list;persistQueue(true);changed?.invoke()}
 fun moveTrack(from:Int,to:Int){if(from !in queue.indices||to !in queue.indices||from==to)return;cancelIncoming();val list=queue.toMutableList();list.add(to,list.removeAt(from));index=movedPlaybackIndex(index,from,to);queue=list;persistQueue(true);changed?.invoke()}
 fun removeTrack(at:Int){if(at !in queue.indices)return;stopRadio();val list=queue.toMutableList();list.removeAt(at);if(list.isEmpty()){close();return};if(at==index){start(list,at.coerceAtMost(list.lastIndex),source=queueTitle,autoplay=playRequested);return};cancelIncoming();if(at<index)index--;queue=list;persistQueue(true);changed?.invoke()}
 fun previous(){if(!transport.send(Player.COMMAND_SEEK_TO_PREVIOUS){it.seekToPrevious()})previousPlayback()}
 internal fun previousPlayback(){if(positionMs>3000)seekPlayback(index,0)else if(index>0)start(queue,index-1,autoplay=playRequested)}
 fun seek(ms:Int){if(!transport.send(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM){it.seekTo(ms.toLong())})seekPlayback(index,ms.toLong())}
 internal fun seekPlayback(target:Int,ms:Long){
  if(target !in queue.indices)return
  if(target!=index){
   start(queue,target,resumeMs=seekPosition(ms,0),autoplay=playRequested)
   return
  }
  if(duration>0){analysis.stop();cancelIncoming();elapsed=seekPosition(ms,duration);player?.seekTo(elapsed.toLong());if(player==null)pendingSeek=elapsed;persistQueue(true);syncAnalysis();changed?.invoke()}
 }
 fun setLoudness(value:Float){volume=if(value.isFinite())value.coerceIn(0f,1f)else 1f;applyVolumes();changed?.invoke()}
 private fun applyVolumes(){player?.volume=volume*(1-fadeFraction);incoming?.volume=volume*fadeFraction}
 private fun attachEqualizer(p:ExoPlayer){
  if(p.audioSessionId<=0)return
  releaseEqualizer()
  runCatching{
   val effect=Equalizer(0,p.audioSessionId);eq=effect
   val limits=effect.bandLevelRange
   check(effect.numberOfBands>0&&limits.size>=2&&limits[0]<=limits[1])
   eqMinimum=limits[0].toInt();eqMaximum=limits[1].toInt()
   bands=(0 until effect.numberOfBands.toInt()).map{b->effect.getCenterFreq(b.toShort())/1000 to 0}
   applyEqualizer()
  }.onFailure{equalizerUnavailable()}
 }
 private fun applyEqualizer(){
  val effect=eq?:return
  val curve=MusicEqualizer.curve(eqMode,eqCustom)
  bands=bands.mapIndexed{i,band->
   effect.setBandLevel(i.toShort(),MusicEqualizer.gainAt(band.first,curve,eqMinimum,eqMaximum).toShort())
   band.first to effect.getBandLevel(i.toShort()).toInt()
  }
  effect.enabled=eqRequested
  eqEnabled=effect.enabled
  check(eqEnabled==eqRequested)
  eqStatus=""
 }
 private fun persistEqualizer(){
  prefs.edit().putBoolean("eq-enabled",eqRequested).putString("eq-mode",eqMode)
   .putString("eq-custom",MusicEqualizer.encodeCustom(eqCustom)).apply()
 }
 private fun releaseEqualizer(){runCatching{eq?.release()};eq=null;eqEnabled=false;bands=emptyList()}
 private fun equalizerUnavailable(){releaseEqualizer();eqStatus="Эквалайзер недоступен на этом устройстве. Выбранный режим сохранён."}
 private fun refreshEqualizer(){
  if(eq==null){player?.let{attachEqualizer(it)};return}
  runCatching{applyEqualizer()}.onFailure{equalizerUnavailable()}
 }
 fun equalize(enabled:Boolean){eqRequested=enabled;persistEqualizer();refreshEqualizer()}
 fun selectEqualizer(mode:String){
  if(mode!=MusicEqualizer.CUSTOM&&MusicEqualizer.preset(mode)==null)return
  if(mode==MusicEqualizer.CUSTOM&&eqCustom.isEmpty())eqCustom=if(bands.isNotEmpty())bands.toList()else MusicEqualizer.curve(eqMode,emptyList())
  eqMode=mode;eqRequested=true;persistEqualizer();refreshEqualizer()
 }
 fun band(index:Int,value:Int){
  val effect=eq?:return
  if(!eqEnabled||index !in bands.indices)return
  runCatching{
   effect.setBandLevel(index.toShort(),value.coerceIn(eqMinimum,eqMaximum).toShort())
   bands=bands.mapIndexed{i,band->if(i==index)band.copy(second=effect.getBandLevel(index.toShort()).toInt())else band}
   eqMode=MusicEqualizer.CUSTOM;eqCustom=bands.toList()
  }.onFailure{equalizerUnavailable()}
 }
 fun saveEqualizerCustom(){persistEqualizer()}
 fun sleep(minutes:Int){
  if(minutes == -1){cancelIncoming();sleepAt= -1L}
  else sleepAt=if(minutes<=0)0 else android.os.SystemClock.elapsedRealtime()+minutes*60000L
 }
 private var listenProgress=ListenProgress()
 fun tick(){
  if(playing){elapsed=positionMs.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
   if(fragmentEnd>0&&elapsed>=fragmentEnd){fragmentEnd=0;pausePlayback();return}
   val trackId=current?.optString("id").orEmpty()
   if(listenProgress.record(trackId,elapsed,duration,android.os.SystemClock.elapsedRealtime())){
    scope.launch {try{api.request("/tracks/$trackId/listen",JSONObject())}
     catch(e:CancellationException){throw e}catch(_:Exception){listenProgress.retry(trackId)}}
   }
   if(repeat&&incoming!=null)cancelIncoming()
   val window=crossfadeWindow(duration,crossfade)
   if(sleepAt != -1L&&!repeat&&window>0&&!attempted&&duration-elapsed<=window+5000){val n=nextIndex();if(n>=0){attempted=true;incomingIndex=n;val epoch=selectionEpoch;val track=queue[n];preload=scope.launch{
    try{val p=create(track);if(epoch!=selectionEpoch||!hosted){p.release();return@launch};incoming=p;p.volume=0f;watch(p);p.prepare()}
    catch(e:CancellationException){throw e}catch(_:Exception){cancelIncoming();attempted=true}
   }}}
   if(incomingReady&&duration-elapsed<=window){if(!fadeStarted){incoming?.play();fadeStarted=true};fadeFraction=crossfadeFraction(elapsed,duration,window);applyVolumes();if(fadeFraction>=0.99f)promote()}
   persistQueue()
  }
  if(sleepAt>0&&android.os.SystemClock.elapsedRealtime()>=sleepAt){pausePlayback();sleepAt=0}
 }
 private fun promote(){
  val p=incoming?:return;val old=player;analysis.stop();player=p;index=incomingIndex
  incoming=null;incomingReady=false;incomingIndex=-1;fadeStarted=false;fadeFraction=0f;attempted=false
  old?.release();duration=p.duration.coerceIn(0,Int.MAX_VALUE.toLong()).toInt();elapsed=p.currentPosition.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
  loading=p.playbackState==Player.STATE_BUFFERING;playing=p.isPlaying
  current?.optString("id")?.let{shuffledPlayed.add(it)};persistQueue(true);p.volume=volume;attachEqualizer(p)
  extendRadio();current?.let{cacheTrack(it)};syncAnalysis();changed?.invoke()
 }
 private fun cancelIncoming(){
  preload?.cancel();preload=null;val previous=incoming;incoming=null;previous?.release()
  incomingReady=false;incomingIndex=-1;fadeStarted=false;fadeFraction=0f;attempted=false;player?.volume=volume
 }
 private fun releasePlayer(){
  analysis.stop();cancelIncoming();releaseEqualizer();eqStatus=""
  val previous=player;player=null;previous?.release();playing=false;audio.abandonAudioFocusRequest(focus)
 }
 fun close(preserveResume:Boolean=false){
  endListening()
  fragmentEnd=0
  selectionEpoch++;elapsed=positionMs.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
  if(preserveResume&&queue.isNotEmpty())persistQueue(true)
  job?.cancel();releasePlayer();loading=false;playRequested=false;playbackFailure=null
  stopRadio();queueTitle="";queue=emptyList();duration=0;elapsed=0;sleepAt=0
  if(!preserveResume)persistQueue(true)
  listenProgress=ListenProgress()
  changed?.invoke()
  if(changed==null) MusicWidgetProvider.clear(context)
 }
 fun logout(preserveResume:Boolean=false){ScreenLink.clear();if (TvSender.session() != null) TvSender.stop();close(preserveResume);MusicWidgetProvider.clear(context);MusicDownloadNotifications.clearAll(context);transport.disconnect();cacheJob?.cancel();audioCache=null;cacheBytes=0;cachedTracks=emptyList();cacheStatus="";savedOverrides=emptyMap();offline=null;downloads=emptyList();downloadRows=emptyList();downloadNotice="";androidx.work.WorkManager.getInstance(context).cancelAllWorkByTag("music-download");context.stopService(Intent(context,MusicPlaybackService::class.java))}
}

/** Media3 treats a seek to duration as ended, potentially advancing the queue. */
internal fun seekPosition(ms:Long, duration:Int):Int =
 ms.coerceIn(0, if(duration>0) duration-1L else Int.MAX_VALUE.toLong()).toInt()
