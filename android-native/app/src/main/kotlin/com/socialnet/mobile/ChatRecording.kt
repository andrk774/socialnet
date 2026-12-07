package com.socialnet.mobile

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.media.MediaPlayer
import android.net.Uri
import android.provider.MediaStore
import android.widget.VideoView
import android.widget.MediaController
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Pause
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import androidx.lifecycle.*
import kotlinx.coroutines.*
import java.io.File

private class ShortVideo:ActivityResultContracts.CaptureVideo(){
 override fun createIntent(context:android.content.Context,input:Uri):Intent=super.createIntent(context,input).putExtra(MediaStore.EXTRA_DURATION_LIMIT,60).putExtra(MediaStore.EXTRA_SIZE_LIMIT,50L*1024*1024)
}
@Composable internal fun ChatRecording(video:Boolean,onAttach:(Uri)->Unit,onClose:()->Unit){
 val context=LocalContext.current;val owner=androidx.lifecycle.compose.LocalLifecycleOwner.current
 var path by rememberSaveable{mutableStateOf("")};var ready by rememberSaveable{mutableStateOf(false)};var retained by remember{mutableStateOf(false)}
 var recorder by remember{mutableStateOf<MediaRecorder?>(null)};var error by remember{mutableStateOf("")};var seconds by remember{mutableIntStateOf(0)}
 fun uri():Uri=FileProvider.getUriForFile(context,context.packageName+".files",File(path))
 fun stop(){val r=recorder?:return;recorder=null;try{r.stop();ready=true}catch(_:Exception){error="Запись слишком короткая. Повторите.";File(path).delete();ready=false}finally{r.release()}}
 val capture=rememberLauncherForActivityResult(ShortVideo()){ok->ready=ok&&path.isNotEmpty()&&File(path).length() in 1..50L*1024*1024;if(!ready){if(path.isNotEmpty())File(path).delete();error="Запись отменена или превышает 50 МБ"}}
 fun start(){error="";ready=false;seconds=0
  try{if(path.isNotEmpty())File(path).delete();val folder=File(context.cacheDir,"shared").apply{mkdirs()};path=File(folder,"recording-${java.util.UUID.randomUUID()}."+if(video)"mp4"else "m4a").absolutePath
   if(video)capture.launch(uri())else{
    val r=if(android.os.Build.VERSION.SDK_INT>=31)MediaRecorder(context)else @Suppress("DEPRECATION") MediaRecorder()
    try{r.setAudioSource(MediaRecorder.AudioSource.MIC);r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);r.setAudioEncodingBitRate(96000);r.setAudioSamplingRate(44100);r.setMaxDuration(290000);r.setOutputFile(path);r.setOnInfoListener{_,what,_->if(what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED)stop()};r.prepare();r.start();recorder=r}catch(e:Exception){r.release();throw e}
   }
  }catch(e:Exception){error="Не удалось начать запись: "+e.message.orEmpty()}
 }
 val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()){grants->if(grants.values.all{it})start()else error="Для записи нужен доступ к микрофону"}
 DisposableEffect(owner){val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_STOP&&!video)stop()};owner.lifecycle.addObserver(observer);onDispose{owner.lifecycle.removeObserver(observer);recorder?.let{runCatching{it.stop()};it.release()};if(!retained&&path.isNotEmpty()&&!context.let{(it as? android.app.Activity)?.isChangingConfigurations?:false})File(path).delete()}}
 LaunchedEffect(recorder){while(recorder!=null){delay(1000);seconds++}}
 AlertDialog(onDismissRequest={stop();onClose()},title={Text(if(video)"Видеосообщение"else "Голосовое сообщение")},text={Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
  Text(if(video)"До 60 секунд и 50 МБ. Запись откроется в камере телефона."else "До 4 минут 50 секунд. Перед отправкой запись можно прослушать.")
  if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
  if(recorder!=null)Text("Запись · ${seconds/60}:${(seconds%60).toString().padStart(2,'0')}")
  if(ready)ChatMediaPreview(null,uri().toString(),video)
  if(recorder!=null)Button(onClick={stop()}){Text("Остановить запись")}else OutlinedButton(onClick={val permissions=if(video)arrayOf(Manifest.permission.CAMERA,Manifest.permission.RECORD_AUDIO)else arrayOf(Manifest.permission.RECORD_AUDIO);if(permissions.all{context.checkSelfPermission(it)==PackageManager.PERMISSION_GRANTED})start()else permission.launch(permissions)}){Text(if(ready)"Записать заново"else "Начать запись")}
 }},confirmButton={TextButton(enabled=ready,onClick={retained=true;onAttach(uri());onClose()}){Text("Прикрепить к сообщению")}},dismissButton={TextButton(onClick={stop();onClose()}){Text("Отмена")}})
}

@Composable internal fun ChatMediaPreview(api:SocialnetApi?,url:String,video:Boolean){
 val context=LocalContext.current;val scope=rememberCoroutineScope();val owner=androidx.lifecycle.compose.LocalLifecycleOwner.current
 var player by remember(url){mutableStateOf<MediaPlayer?>(null)};var view by remember(url){mutableStateOf<VideoView?>(null)}
 var opened by remember(url){mutableStateOf(false)};var playing by remember(url){mutableStateOf(false)};var busy by remember(url){mutableStateOf(false)};var error by remember(url){mutableStateOf("")};var headers by remember(url){mutableStateOf<Map<String,String>>(emptyMap())};var position by remember(url){mutableIntStateOf(0)};var duration by remember(url){mutableIntStateOf(0)}
 val target=if(api!=null)BuildConfig.SERVER_URL.trimEnd('/')+api.mediaPath(url)else url
 DisposableEffect(url,owner){val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_STOP){runCatching{player?.pause()};view?.pause();playing=false}};owner.lifecycle.addObserver(observer);onDispose{owner.lifecycle.removeObserver(observer);player?.release();view?.stopPlayback()}}
 LaunchedEffect(playing){while(playing){position=runCatching{player?.currentPosition?:0}.getOrDefault(0);delay(250)}}
 val toggle:()->Unit={
  if(player!=null){if(playing)player!!.pause()else player!!.start();playing=!playing}
  else{busy=true;error="";scope.launch{try{headers=api?.mediaHeaders(url)?:emptyMap();if(video){opened=true;busy=false}else{val p=MediaPlayer();player=p;p.setDataSource(context,Uri.parse(target),headers);p.setOnPreparedListener{duration=it.duration;busy=false;it.start();playing=true};p.setOnCompletionListener{playing=false;position=0};p.setOnErrorListener{_,_,_->error="Не удалось воспроизвести аудио";busy=false;playing=false;p.release();player=null;true};p.prepareAsync()}}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e);player?.release();player=null;busy=false}}}
 }
 Column{
 if(error.isNotBlank())Text(error,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.error)
 if(video){
  if(opened)AndroidView(factory={VideoView(it).also{v->view=v;v.setMediaController(MediaController(it));v.setVideoURI(Uri.parse(target),headers);v.setOnPreparedListener{v.start()};v.setOnErrorListener{_,_,_->error="Не удалось воспроизвести видео";opened=false;true}}},modifier=Modifier.fillMaxWidth().height(200.dp))
  else FilledTonalButton(enabled=!busy,onClick=toggle){Text(if(busy)"Загрузка…"else "Смотреть видео")}
 }else Surface(shape=RoundedCornerShape(20.dp),color=MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha=.7f),modifier=Modifier.widthIn(max=320.dp).fillMaxWidth()){
  Row(Modifier.padding(horizontal=10.dp,vertical=6.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
   FilledIconButton(onClick=toggle,enabled=!busy,modifier=Modifier.size(48.dp)){
    if(busy)CircularProgressIndicator(Modifier.size(22.dp),strokeWidth=2.dp,color=MaterialTheme.colorScheme.primary)
    else Icon(if(playing)Icons.Default.Pause else Icons.Default.PlayArrow,if(playing)"Приостановить голосовое"else "Воспроизвести голосовое")
   }
   Column(Modifier.weight(1f)){
    Slider(value=position.toFloat().coerceIn(0f,duration.coerceAtLeast(1).toFloat()),onValueChange={position=it.toInt();player?.seekTo(position)},enabled=duration>0&&!busy,valueRange=0f..duration.coerceAtLeast(1).toFloat(),modifier=Modifier.fillMaxWidth().height(30.dp).semantics{contentDescription="Позиция голосового сообщения"})
    fun clock(ms:Int)="${ms/60000}:${(ms/1000%60).toString().padStart(2,'0')}"
    Text(if(busy)"Загрузка…"else if(duration>0)"${clock(position)} / ${clock(duration)}"else "Голосовое сообщение",style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant,modifier=Modifier.padding(start=8.dp))
   }
  }
 }
 }
}
