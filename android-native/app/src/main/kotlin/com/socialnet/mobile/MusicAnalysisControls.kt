package com.socialnet.mobile

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner

@Composable fun ObserveMusicAnalysis(s:MusicSession) {
    val owner=LocalLifecycleOwner.current
    DisposableEffect(owner,s) {
        val observer=LifecycleEventObserver { _,_->s.setAnalysisVisible(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
        owner.lifecycle.addObserver(observer)
        s.setAnalysisVisible(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))
        onDispose { owner.lifecycle.removeObserver(observer);s.setAnalysisVisible(false) }
    }
}

@Composable fun MusicAnalysisControls(s:MusicSession) {
    val context=LocalContext.current
    var denied by remember { mutableStateOf(false) }
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted->denied=!granted;s.enableAnalysis(granted)}
    fun enable(){denied=false;if(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)s.enableAnalysis(true)else permission.launch(Manifest.permission.RECORD_AUDIO)}
    HorizontalDivider(Modifier.padding(vertical=16.dp))
    Text("Обложка во время воспроизведения",style=MaterialTheme.typography.titleMedium)
    PlayerChips(coverModes,s.coverMotion,s::changeCoverMotion)
    Text("Движение останавливается на паузе и в режиме энергосбережения.",style=MaterialTheme.typography.bodySmall)
    Text("Анимация плеера",style=MaterialTheme.typography.titleMedium)
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
        Text("Метка перемотки на волне и спектре",Modifier.weight(1f))
        Switch(s.showWaveMarker,{s.changeWaveMarker(it)})
    }
    playerStyleNames.forEach{(key,title)->
        Surface(onClick={s.changeAnimationStyle(key)},modifier=Modifier.fillMaxWidth().padding(vertical=4.dp),shape=RoundedCornerShape(16.dp),color=if(s.animationStyle==key)MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer){
            Column(Modifier.padding(12.dp)){
                Row(verticalAlignment=Alignment.CenterVertically){
                    RadioButton(selected=s.animationStyle==key,onClick={s.changeAnimationStyle(key)})
                    Text(title,Modifier.weight(1f),style=MaterialTheme.typography.titleSmall)
                }
                PlaybackWave(true,Modifier.fillMaxWidth().height(44.dp),previewOnly=true,color=MaterialTheme.colorScheme.primary,progress=.58f,visualStyle=key,amplitudeScale=s.waveAmplitude,frequencyScale=s.waveFrequency,showMarker=s.showWaveMarker)
            }
        }
    }
    if(s.animationStyle=="spectrum"&&!s.analysisEnabled)Text("Пока анализ выключен, спектр — декоративная анимация.",style=MaterialTheme.typography.bodySmall)
    Text("Анализ музыки",style=MaterialTheme.typography.titleMedium)
    Text("Анализируется звук текущего трека. Android требует разрешение «Микрофон» для Visualizer; запись с микрофона не ведётся. Анализ работает только при открытом плеере.",style=MaterialTheme.typography.bodySmall)
    Row(verticalAlignment=Alignment.CenterVertically){Text("Реакция на музыку",Modifier.weight(1f));Switch(s.analysisEnabled,{if(it)enable()else s.enableAnalysis(false)})}
    if(denied)Text("Разрешение не предоставлено. Доступна обычная анимация волны.",style=MaterialTheme.typography.bodySmall)
    if(s.analysisEnabled) {
        Text(s.analysisStatus.ifBlank { "Ожидание воспроизведения" },style=MaterialTheme.typography.bodySmall)
        if(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)TextButton(onClick={enable()}){Text("Разрешить анализ аудио")}
        Text("Чувствительность к басам · ${"%.1f".format(s.bassSensitivity)}×")
        Slider(s.bassSensitivity,{s.changeBassSensitivity(it)},valueRange=.5f..3f)
        Text("Ритм определяется по низкочастотным ударам. BPM — приблизительная оценка: появится после нескольких устойчивых ударов. При плавном переходе анализируется основной трек.",style=MaterialTheme.typography.bodySmall)
    }
    Text("Амплитуда · ${"%.0f".format(s.waveAmplitude*100)} %")
    Slider(s.waveAmplitude,{s.changeWaveAmplitude(it)},valueRange=0f..2f)
    Text("Частота волны · ${"%.1f".format(s.waveFrequency)}×")
    Slider(s.waveFrequency,{s.changeWaveFrequency(it)},valueRange=.5f..3f)
    Row(verticalAlignment=Alignment.CenterVertically){Text("Тактильный отклик при перемотке",Modifier.weight(1f));Switch(s.hapticSeek,{s.changeHapticSeek(it)})}
    TextButton(onClick={s.changeWaveAmplitude(1f);s.changeBassSensitivity(1f);s.changeWaveFrequency(1f);s.changeWaveMarker(true)}){Text("Сбросить параметры волны")}
}

@Composable fun MusicAnalysisSummary(s:MusicSession) {
    if(!s.analysisEnabled)return
    val active=s.analysisStatus=="Анализируется звук трека"
    val tempo=s.spectrum.bpm?.let { "≈ $it BPM" }?:"Определяем ритм…"
    Text(if(active)"${if(s.spectrumMode)"Спектр"else "Реакция на басы"} · $tempo" else s.analysisStatus.ifBlank{"Ожидание звука"},style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable internal fun PlayerChips(options: Map<String,String>, selected: String, change: (String)->Unit) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
        options.forEach { (key,label) ->
            FilterChip(selected==key, onClick={change(key)}, label={Text(label)})
        }
    }
}
