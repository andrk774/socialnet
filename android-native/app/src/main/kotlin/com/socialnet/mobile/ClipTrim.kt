package com.socialnet.mobile

import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.media3.common.MediaItem
import androidx.media3.transformer.*
import androidx.media3.transformer.Composition
import java.io.File
import kotlinx.coroutines.*

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
internal fun ClipTrim(input: File, onBusy:(Boolean)->Unit, onEdited:(File)->Unit) {
    val context=LocalContext.current.applicationContext
    var duration by remember(input) { mutableLongStateOf(0L) }
    var expanded by remember(input) { mutableStateOf(false) }
    var mute by remember(input) { mutableStateOf(false) }
    var running by remember(input) { mutableStateOf<Transformer?>(null) }
    var pending by remember(input) { mutableStateOf<File?>(null) }
    var failed by remember(input) { mutableStateOf(false) }
    LaunchedEffect(input) {
        duration=withContext(Dispatchers.IO) {
            runCatching {
                val retriever=MediaMetadataRetriever()
                try {
                    retriever.setDataSource(input.absolutePath)
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                } finally { retriever.release() }
            }.getOrDefault(0L)
        }
    }
    fun end(cancel:Boolean) {
        val engine=running
        running=null
        if(cancel) engine?.cancel()
        pending?.delete()
        pending=null
        onBusy(false)
    }
    DisposableEffect(input){onDispose{ if(running!=null)end(true) }}
    if(duration<300)return
    val max=duration/1000f
    var range by remember(input,duration){ mutableStateOf(0f..max) }
    Column(Modifier.fillMaxWidth().padding(horizontal=12.dp)){
        if(!expanded) TextButton(onClick={expanded=true}) { Text("Обрезать или убрать звук") }
        else if(running!=null) {
            LinearProgressIndicator(Modifier.fillMaxWidth())
            TextButton(onClick={end(true)}){Text("Отменить обработку")}
        } else {
            Text("%.1f — %.1f с".format(range.start,range.endInclusive))
            RangeSlider(value=range,onValueChange={ range=it },valueRange=0f..max)
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                FilterChip(selected=mute,onClick={mute=!mute},label={Text("Без звука")})
                TextButton(onClick={expanded=false}){Text("Закрыть")}
                Button(enabled=range.endInclusive-range.start>=.25f,onClick={
                    failed=false
                    try{
                        val output=File(input.parentFile,"edit-${java.util.UUID.randomUUID()}.mp4")
                        pending=output
                        val clip=MediaItem.ClippingConfiguration.Builder()
                            .setStartPositionMs((range.start*1000).toLong()).setEndPositionMs((range.endInclusive*1000).toLong()).build()
                        val item=EditedMediaItem.Builder(MediaItem.Builder().setUri(Uri.fromFile(input)).setClippingConfiguration(clip).build()).setRemoveAudio(mute).build()
                        val engine=Transformer.Builder(context).addListener(object:Transformer.Listener{
                            override fun onCompleted(composition:Composition,exportResult:ExportResult){
                                if(pending!=output)return
                                if(output.length()==0L){failed=true;end(false);return}
                                pending=null
                                end(false)
                                onEdited(output)
                            }
                            override fun onError(composition:Composition,exportResult:ExportResult,exportException:ExportException){
                                if(pending==output){ failed=true;end(false) }
                            }
                        }).build()
                        running=engine
                        onBusy(true)
                        engine.start(item,output.absolutePath)
                    }catch(_:Exception){failed=true;end(true)}
                }){Text("Применить")}
            }
            if(failed)Text("Обработка не удалась. Исходное видео сохранено.",color=MaterialTheme.colorScheme.error)
        }
    }
}
