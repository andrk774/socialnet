package com.socialnet.mobile

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.*
import androidx.core.content.ContextCompat
import androidx.lifecycle.*
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.*
import java.io.File
import java.util.Locale
import kotlin.math.*

private val accent=Color(0xFF91C5FF)
private val dim=Color(0x99070E19)
private val record=Color(0xFFFF484F)

@Composable internal fun StoryCamera(onClose:()->Unit,onPhoto:(android.net.Uri)->Unit,onVideo:(File)->Unit){
    val context=LocalContext.current
    val owner=LocalLifecycleOwner.current
    fun allowed(name:String)=ContextCompat.checkSelfPermission(context,name)==PackageManager.PERMISSION_GRANTED
    var granted by remember{mutableStateOf(allowed(Manifest.permission.CAMERA))}
    var audio by remember{mutableStateOf(false)}
    var deniedMic by remember{mutableStateOf(false)}
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){granted=it}
    val mic=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){audio=it;deniedMic=!it}
    LaunchedEffect(Unit){if(!granted)permission.launch(Manifest.permission.CAMERA)}
    DisposableEffect(owner){
        val listener=LifecycleEventObserver{_,event->
            if(event==Lifecycle.Event.ON_RESUME){
                granted=allowed(Manifest.permission.CAMERA)
                if(!allowed(Manifest.permission.RECORD_AUDIO))audio=false
            }
        }
        owner.lifecycle.addObserver(listener)
        onDispose{owner.lifecycle.removeObserver(listener)}
    }

    var tuning by remember{mutableStateOf(PhotoTuning())}
    var front by remember{mutableStateOf(true)}
    var grid by remember{mutableStateOf(false)}
    val decor=remember{mutableStateOf(StoryEffect(look=savedMaskLook(context)))}
    var photo by remember{mutableStateOf<Bitmap?>(null)}
    var movie by remember{mutableStateOf<File?>(null)}
    var handedOff by remember{mutableStateOf(false)}
    DisposableEffect(Unit){onDispose{if(!handedOff)movie?.delete()}}
    photo?.let{
        PhotoEditor(null,it,decor.value,{photo=null},onPhoto)
        return
    }
    var active by remember{mutableStateOf<StoryCameraSession?>(null)}
    var busy by remember{mutableStateOf(false)}
    fun back(){
        if(busy)return
        when {
            movie!=null -> { movie?.delete(); movie=null }
            active?.filming==true -> active?.stop()
            else -> onClose()
        }
    }
    Dialog(onDismissRequest=::back,properties=DialogProperties(usePlatformDefaultWidth=false)){
        MaterialTheme(colorScheme=darkColorScheme(primary=accent)){
            Surface(Modifier.fillMaxSize(),color=Color(0xFF080C13),contentColor=Color.White){
                Column(Modifier.fillMaxSize().systemBarsPadding()){
                    val session=active
                    val video=tuning.mode==ShootMode.VIDEO
                    val locked=busy || session?.filming==true
                    Row(Modifier.fillMaxWidth().padding(horizontal=6.dp),verticalAlignment=Alignment.CenterVertically){
                        IconButton(onClick=::back,enabled=!locked){Icon(Icons.Default.Close,if(movie==null)"Закрыть камеру" else "Переснять")}
                        Text(if(movie!=null)"Ваше видео" else if(session?.filming==true)recordTime(session.seconds) else "Камера",
                            Modifier.weight(1f),style=MaterialTheme.typography.titleMedium,maxLines=1)
                        if(movie==null && granted){
                            if(video) IconButton(enabled=!locked,onClick={
                                deniedMic=false
                                if(audio)audio=false else if(allowed(Manifest.permission.RECORD_AUDIO))audio=true
                                else mic.launch(Manifest.permission.RECORD_AUDIO)
                            }){
                                Icon(if(audio)Icons.Default.Mic else Icons.Default.MicOff,
                                    if(audio)"Выключить микрофон" else "Включить микрофон",tint=if(audio)accent else Color.White)
                            }
                            if(session!=null&&session.lights.size>1){
                                val light=session.light
                                IconButton(enabled=!busy,onClick=session::cycleLight){
                                    Icon(when(light){
                                        CameraLight.OFF->Icons.Default.FlashOff
                                        CameraLight.AUTO->Icons.Default.FlashAuto
                                        else->Icons.Default.FlashOn
                                    },light.label,tint=if(light!=CameraLight.OFF)Color(0xFFFFD966) else Color.White)
                                }
                            }
                            IconButton(onClick={grid=!grid}){
                                Icon(Icons.Default.GridOn,if(grid)"Скрыть сетку" else "Показать сетку",tint=if(grid)accent else Color.White)
                            }
                        }
                    }
                    val file=movie
                    if(file!=null){
                        key(file) { ShotVideoPlayer(file,Modifier.weight(1f).fillMaxWidth()) }
                        ClipTrim(file,{busy=it}){edited->movie=edited;file.delete()}
                        Row(Modifier.fillMaxWidth().padding(12.dp),verticalAlignment=Alignment.CenterVertically){
                            TextButton(enabled=!busy,onClick=::back){Text("Переснять")}
                            Button(enabled=!busy,onClick={handedOff=true;onVideo(file)},modifier=Modifier.weight(1f)){Text("Использовать видео")}
                        }
                    }else if(!granted){
                        Column(Modifier.fillMaxSize().padding(24.dp),verticalArrangement=Arrangement.Center,horizontalAlignment=Alignment.CenterHorizontally){
                            Text("Разрешите доступ к камере",style=MaterialTheme.typography.titleMedium)
                            Text("Снимки и видео останутся на телефоне до публикации.",Modifier.padding(vertical=16.dp))
                            Button(onClick={permission.launch(Manifest.permission.CAMERA)}){Text("Разрешить камеру")}
                            TextButton(onClick={context.startActivity(android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+context.packageName)))}){Text("Открыть настройки")}
                        }
                    }else{
                        if(video && deniedMic)Text("Нет доступа к микрофону. Запись будет без звука.",Modifier.padding(horizontal=16.dp))
                        LiveCamera(
                            front,tuning,grid,audio,decor,busy,
                            onBusy={busy=it},onSession={active=it},
                            onTuning={tuning=it},onFlip={front=!front},
                            onShot={photo=it},onRecording={movie=it}
                        )
                    }
                }
            }
        }
    }
}

@Composable internal fun ShotVideoPlayer(file:File,modifier:Modifier){
    val context=LocalContext.current
    val owner=LocalLifecycleOwner.current
    val player=remember(file){VideoView(context)}
    var failed by remember(file){mutableStateOf(false)}
    var playing by remember(file){mutableStateOf(false)}
    var ready by remember(file){mutableStateOf(false)}
    Box(modifier.background(Color.Black),contentAlignment=Alignment.Center){
        AndroidView(factory={
            player.apply{
                setOnErrorListener{_,_,_->failed=true;playing=false;true}
                setOnPreparedListener{seekTo(1);ready=true}
                setOnCompletionListener{playing=false;seekTo(1)}
                setVideoPath(file.absolutePath)
            }
        },modifier=Modifier.fillMaxSize())
        if(failed)Text("Видео не удалось открыть",color=Color.White)
        else if(!ready)CircularProgressIndicator()
        else Box(Modifier.fillMaxSize().clickable(role=Role.Button,onClickLabel=if(playing)"Пауза" else "Смотреть видео"){
            if(playing)player.pause() else player.start()
            playing=!playing
        },contentAlignment=if(playing)Alignment.BottomStart else Alignment.Center){
            Icon(if(playing)Icons.Default.Pause else Icons.Default.PlayArrow,if(playing)"Пауза" else "Смотреть видео",
                Modifier.padding(8.dp).size(if(playing)36.dp else 56.dp).background(dim,CircleShape).padding(6.dp),tint=Color.White)
        }
    }
    DisposableEffect(owner,player) {
        val listener=LifecycleEventObserver{_,event->
            if(event==Lifecycle.Event.ON_PAUSE){player.pause();playing=false}
        }
        owner.lifecycle.addObserver(listener)
        onDispose{owner.lifecycle.removeObserver(listener);player.stopPlayback()}
    }
}

@Composable private fun LiveCamera(
    front:Boolean,tuning:PhotoTuning,grid:Boolean,audio:Boolean,decor:MutableState<StoryEffect>,busy:Boolean,
    onBusy:(Boolean)->Unit,onSession:(StoryCameraSession?)->Unit,onTuning:(PhotoTuning)->Unit,
    onFlip:()->Unit,onShot:(Bitmap)->Unit,onRecording:(File)->Unit
){
    val context=LocalContext.current
    val owner=LocalLifecycleOwner.current
    val scope=rememberCoroutineScope()
    val window=(LocalView.current.parent as? DialogWindowProvider)?.window
    val view=remember{PreviewView(context).also{
        it.implementationMode=PreviewView.ImplementationMode.COMPATIBLE
        it.scaleType=PreviewView.ScaleType.FILL_CENTER
    }}
    var size by remember{mutableStateOf(IntSize.Zero)}
    var attempt by remember{mutableIntStateOf(0)}
    val video=tuning.mode==ShootMode.VIDEO
    val session=remember(front,video,attempt){StoryCameraSession(context,view,video)}
    val processor=remember{CameraProcessor()}
    DisposableEffect(processor){onDispose{processor.close()}}
    var tools by remember{mutableStateOf(false)}
    var frame by remember(session,tuning.mode){mutableStateOf<CameraFrame?>(null)}
    var manual by remember(session){mutableStateOf<CameraPoint?>(null)}
    val latest by rememberUpdatedState(tuning)
    val readySize=size!=IntSize.Zero
    DisposableEffect(owner,session,readySize){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_PAUSE)session.stop()}
        owner.lifecycle.addObserver(observer)
        if(readySize){
            onSession(session)
            session.bind(owner,front,window)
        }
        onDispose{
            owner.lifecycle.removeObserver(observer)
            if(readySize)session.release()
            onSession(null)
        }
    }
    LaunchedEffect(manual){if(manual!=null){delay(1800);manual=null}}
    LaunchedEffect(session.ready,tuning.mode,session){if(session.ready)session.night(tuning.mode==ShootMode.NIGHT)}
    LaunchedEffect(session,session.ready,busy,tuning.mode){
        if(!session.ready || busy)return@LaunchedEffect
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED){
            var lastFocus:CameraPoint?=null
            var lastTime=0L
            var previousFaces = emptyList<StoryFace>()
            var lastFrame = 0L
            while(isActive){
                val snap=view.bitmap
                if(snap!=null)try{
                    val scale=min(1f,560f/max(snap.width,snap.height))
                    val small=Bitmap.createScaledBitmap(snap,max(1,(snap.width*scale).roundToInt()),max(1,(snap.height*scale).roundToInt()),true)
                    if(small!==snap)snap.recycle()
                    val raw=try { processor.process(small,latest,false) } finally { small.recycle() }
                    val now = android.os.SystemClock.elapsedRealtime()
                    val result = if (now-lastFrame <= 350 && decor.value.hasFaceLayer)
                        raw.copy(faces=steadyMasks(previousFaces,raw.faces)) else raw
                    previousFaces=result.faces
                    lastFrame=now
                    frame=result
                    val face=result.faces.maxByOrNull{it.width}
                    if(face!=null && manual==null){
                        val point=CameraPoint(face.x,face.y)
                        val old=lastFocus
                        val time=android.os.SystemClock.elapsedRealtime()
                        if(old==null || (time-lastTime>1800 && (abs(point.x-old.x)+abs(point.y-old.y)>.12f))){
                            session.focus(point)
                            lastFocus=point
                            lastTime=time
                        }
                    }
                }catch(e:CancellationException){throw e}catch(_:Exception){frame=null}
                delay(if(video)260L else if(tuning.processed || decor.value.hasFaceLayer)55L else 145L)
            }
        }
    }
    fun mode(next:ShootMode){
        if(session.filming || busy || tuning.mode==next)return
        tools=false
        manual=null
        onTuning(latest.copy(mode=next,focus=CameraPoint()))
    }
    fun shutter(){
        if(!session.ready || busy || session.stopping)return
        if(video){
            if(session.filming)session.stop() else session.start(audio,onRecording)
            return
        }
        onBusy(true)
        scope.launch{
            try{
                val original=session.photo()
                val image=processor.process(original,tuning,true).bitmap ?: error("Нет снимка")
                if(image!==original)original.recycle()
                onShot(image)
            }catch(e:CancellationException){throw e}
            catch(_:Exception){session.error="Не удалось сохранить снимок. Повторите съёмку."}
            finally{onBusy(false)}
        }
    }

    BoxWithConstraints(Modifier.fillMaxSize()){
        val landscape=maxWidth>maxHeight
        val controlsWidth=if(landscape)minOf(276.dp,maxWidth*.42f) else maxWidth
        val viewport=if(landscape)Modifier.padding(end=controlsWidth).fillMaxSize()
            else Modifier.padding(bottom=140.dp).fillMaxSize()
        Box(viewport.padding(horizontal=6.dp).clip(RoundedCornerShape(22.dp)).background(Color.Black)){
            AndroidView(factory={view},modifier=Modifier.fillMaxSize().onSizeChanged{size=it})
            val result=frame
            if(!busy)result?.bitmap?.let{Image(it.asImageBitmap(),null,Modifier.fillMaxSize(),contentScale=ContentScale.FillBounds)}
            if(!video && !busy){
                AndroidView(factory={StoryEffectView(it)},update={v->
                    v.effect=decor.value
                    v.faces=result?.faces.orEmpty()
                    v.invalidate()
                },modifier=Modifier.fillMaxSize())
            }
            if(!busy){
                FocusOverlay(result?.faces.orEmpty(),manual,grid,Modifier.fillMaxSize())
                Box(Modifier.fillMaxSize().shotGestures(session,tuning.mode,::mode){point->
                    manual=point
                    session.focus(point)
                    onTuning(latest.copy(focus=point))
                })
            }
            if(!tools && !busy){
                Column(Modifier.align(Alignment.BottomCenter).padding(bottom=8.dp),horizontalAlignment=Alignment.CenterHorizontally){
                    if(tuning.needsPerson){
                        if(tuning.mode==ShootMode.PORTRAIT && result!=null && !result.subject && tuning.blur>0){
                            Text("Поместите человека в кадр",Modifier.background(dim,CircleShape).padding(8.dp),style=MaterialTheme.typography.labelSmall)
                        }
                        TuningPanel(tuning,onTuning)
                    }
                    if(video && !session.filming)Text(if(audio)"Со звуком · до 60 с" else "Без звука · до 60 с",
                        Modifier.background(dim,CircleShape).padding(8.dp),style=MaterialTheme.typography.labelMedium)
                    if(session.ready&&session.maxZoom>session.minZoom){
                        Row(Modifier.background(dim,CircleShape).padding(horizontal=5.dp)){
                            val levels=listOf(session.minZoom,1f,2f,min(5f,session.maxZoom)).filter{it in session.minZoom..session.maxZoom}.distinct().sorted()
                            val nearest=levels.minByOrNull{abs(it-session.zoom)}
                            levels.forEach{z->
                                val current=z==nearest
                                val label=String.format(Locale.ROOT,"%.1f",if(current)session.zoom else z).removeSuffix(".0")+"×"
                                Box(Modifier.size(44.dp).clip(CircleShape).clickable{session.changeZoom(z)},contentAlignment=Alignment.Center){
                                    Text(label,color=if(current)Color(0xFFFFD966) else Color.White,style=MaterialTheme.typography.labelLarge)
                                }
                            }
                        }
                    }
                }
            }
            if(tools && !video)Box(Modifier.align(Alignment.BottomCenter)){
                CameraDecorations(decor,result?.faces.orEmpty(),true,busy)
            }
            if(session.error.isNotBlank()){
                Column(Modifier.align(Alignment.TopCenter).background(dim,RoundedCornerShape(16.dp)).padding(12.dp)){
                    Text(session.error)
                    TextButton(onClick={if(session.ready)session.error="" else attempt++}){Text(if(session.ready)"Понятно" else "Повторить")}
                }
            }
            if(busy || (!session.ready && session.error.isBlank()))CircularProgressIndicator(Modifier.align(Alignment.Center))
        }
        val controls=if(landscape)Modifier.align(Alignment.CenterEnd) else Modifier.align(Alignment.BottomCenter)
        Column(controls.width(controlsWidth),horizontalAlignment=Alignment.CenterHorizontally){
            if(session.filming)Box(Modifier.fillMaxWidth().height(48.dp),contentAlignment=Alignment.Center){
                LinearProgressIndicator(progress={session.seconds/60f},modifier=Modifier.fillMaxWidth(.7f),color=record)
            }else ModeSelector(tuning.mode,controlsWidth,!busy,::mode)
            Row(Modifier.fillMaxWidth().height(92.dp).padding(horizontal=12.dp),
                horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                if(video || session.filming)Spacer(Modifier.size(48.dp))
                else IconButton(enabled=!busy,onClick={tools=!tools}){
                    Icon(Icons.Default.AutoAwesome,"Маски и оформление",tint=if(tools)accent else Color.White)
                }
                val action=when{session.filming->"Остановить запись";video->"Записать видео";else->"Сделать фото"}
                Box(Modifier.size(74.dp).clip(CircleShape).border(3.dp,Color.White,CircleShape)
                    .semantics{contentDescription=action}.clickable(enabled=session.ready&&!busy&&!session.stopping,role=Role.Button,onClick=::shutter),
                    contentAlignment=Alignment.Center){
                    Box(Modifier.size(if(session.filming)30.dp else 60.dp).background(if(video)record else Color.White,
                        if(session.filming)RoundedCornerShape(6.dp) else CircleShape))
                }
                IconButton(enabled=!session.filming&&!busy&&session.canFlip,onClick=onFlip){
                    Icon(Icons.Default.Cameraswitch,"Сменить камеру")
                }
            }
        }
    }
}

@Composable private fun TuningPanel(tuning:PhotoTuning,change:(PhotoTuning)->Unit){
    var beauty by remember(tuning.mode){mutableStateOf(false)}
    Row(Modifier.padding(4.dp).widthIn(max=370.dp).height(48.dp).background(dim,CircleShape).padding(horizontal=10.dp),
        verticalAlignment=Alignment.CenterVertically){
        if(tuning.mode==ShootMode.PORTRAIT){
            for(retouch in listOf(false,true)){
                val active=beauty==retouch
                Box(Modifier.height(44.dp).clip(CircleShape)
                    .semantics{selected=active}.clickable(role=Role.Tab){beauty=retouch}
                    .padding(horizontal=8.dp),contentAlignment=Alignment.Center){
                    Text(if(retouch)"Ретушь" else "Фон",style=MaterialTheme.typography.labelLarge,
                        color=if(active)accent else Color.White)
                }
            }
        }else Text("Размытие",style=MaterialTheme.typography.labelMedium)
        Slider(value=if(beauty)tuning.retouch else tuning.blur,
            onValueChange={change(if(beauty)tuning.copy(retouch=it) else tuning.copy(blur=it))},
            modifier=Modifier.weight(1f).padding(horizontal=8.dp).semantics{contentDescription=if(beauty)"Ретушь" else "Размытие фона"})
        Text(((if(beauty)tuning.retouch else tuning.blur)*100).roundToInt().toString()+"%",style=MaterialTheme.typography.labelSmall)
    }
}

@Composable private fun ModeSelector(mode:ShootMode,width:Dp,enabled:Boolean,change:(ShootMode)->Unit){
    val state=rememberLazyListState(initialFirstVisibleItemIndex=mode.ordinal)
    LaunchedEffect(mode){state.animateScrollToItem(mode.ordinal)}
    LazyRow(state=state,modifier=Modifier.height(48.dp),contentPadding=PaddingValues(horizontal=maxOf(0.dp,(width-104.dp)/2))){
        items(ShootMode.entries.size){i->
            val item=ShootMode.entries[i]
            Column(Modifier.width(104.dp).fillMaxHeight().semantics{selected=item==mode}
                .clickable(enabled=enabled,role=Role.Tab){change(item)},verticalArrangement=Arrangement.Center,horizontalAlignment=Alignment.CenterHorizontally){
                Text(item.label,style=MaterialTheme.typography.labelLarge,fontWeight=FontWeight.SemiBold,color=if(item==mode)accent else Color.White)
                Box(Modifier.padding(top=4.dp).size(5.dp).background(if(item==mode)accent else Color.Transparent,CircleShape))
            }
        }
    }
}
