package com.socialnet.mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal data class TrailPoint(val lat:Double,val lon:Double,val epoch:Long) {
    fun valid() = lat in -90.0..90.0 && lon in -180.0..180.0 && epoch > 0
}

internal fun buildTrailFile(points: List<TrailPoint>): ByteArray {
    require(points.size in 2..50000 && points.all(TrailPoint::valid))
    return buildString {
        append("""<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="SocialNet" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>""")
        points.forEach { p ->
            append("<trkpt lat=\"").append(p.lat).append("\" lon=\"").append(p.lon)
            append("\"><time>").append(Instant.ofEpochMilli(p.epoch)).append("</time></trkpt>")
        }
        append("</trkseg></trk></gpx>")
    }.toByteArray()
}

@Composable
internal fun RouteRecorder(api: SocialnetApi) {
    val context=LocalContext.current
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val scope=rememberCoroutineScope()
    val points=remember { mutableStateListOf<TrailPoint>() }
    var recording by remember { mutableStateOf(false) }
    var confirmClose by remember { mutableStateOf(false) }
    var cutoff by remember { mutableIntStateOf(1) }
    val hidden=listOf(0,200,500,1000)[cutoff]
    var consent by remember { mutableStateOf(false) }
    var metres by remember { mutableFloatStateOf(0f) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var saved by remember { mutableStateOf(emptyList<JSONObject>()) }
    var revision by remember { mutableIntStateOf(0) }
    val launcher=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if(granted[Manifest.permission.ACCESS_FINE_LOCATION]==true) recording=true
        else error="Для записи трека нужна точная геопозиция. Запись не начата."
    }
    LaunchedEffect(revision) {
        try { saved=api.request("/routes?limit=60", allowOffline=false).objectItems() }
        catch(e:CancellationException){throw e}
        catch(_:Exception){error="Не удалось загрузить маршруты. Запись работает без сети."}
    }
    BackHandler(points.isNotEmpty() || recording || busy) { if(!busy) confirmClose=true }
    if(confirmClose) AlertDialog(onDismissRequest={confirmClose=false},title={Text("Сбросить запись?")},
        text={Text("Несохранённые точки будут удалены с телефона.")}, confirmButton={
            TextButton({recording=false;points.clear();metres=0f;confirmClose=false;notice=""}){Text("Сбросить")}
        }, dismissButton={TextButton({confirmClose=false}){Text("Продолжить")}})
    if(recording) DisposableEffect(lifecycle,context) {
        val manager=context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val listener=object:LocationListener {
            override fun onLocationChanged(fix: Location) {
                if(!recording || !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return
                val next=TrailPoint(fix.latitude,fix.longitude,fix.time)
                if(!next.valid() || !fix.hasAccuracy() || fix.accuracy>50 || points.size>=50000) return
                points.lastOrNull()?.let { last ->
                    if(next.epoch<=last.epoch) return
                    val out=FloatArray(1)
                    Location.distanceBetween(last.lat,last.lon,next.lat,next.lon,out)
                    if(out[0]<5f) return
                    metres+=out[0]
                }
                points+=next
                if(points.size==50000) recording=false
            }
            override fun onProviderDisabled(provider:String) { recording=false;error="GPS выключен" }
            override fun onProviderEnabled(provider:String) {}
            @Deprecated("Старые версии Android")
            override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?) {}
        }
        val watcher=LifecycleEventObserver { _,e -> if(e==Lifecycle.Event.ON_PAUSE) {
            recording=false
            manager.removeUpdates(listener)
            notice="Запись остановлена при уходе с экрана"
        }}
        lifecycle.addObserver(watcher)
        if(ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED &&
            manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            try { manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,5000L,5f,listener,Looper.getMainLooper()) }
            catch(_:Exception){ recording=false;error="Запись недоступна. Проверьте разрешения GPS." }
        } else { recording=false;error="Включите точную геопозицию и GPS" }
        onDispose { lifecycle.removeObserver(watcher);manager.removeUpdates(listener) }
    }
    if(consent) AlertDialog(onDismissRequest={consent=false},title={Text("Сохранить маршрут в профиле?")},
        text={Text("На сервер будет передан весь трек с координатами и временем. "+(if(hidden==0)"Начало и конец не будут скрыты." else "Сервер скроет по "+hidden+" м с каждого конца.")+" Маршрут останется закрытым.")},
        confirmButton={Button({
            consent=false
            busy=true
            error=""
            scope.launch {
                try {
                    api.uploadTrail(buildTrailFile(points.toList()),hidden)
                    notice="Маршрут сохранён"
                    points.clear()
                    metres=0f
                    revision++
                } catch(e:CancellationException){throw e}
                catch(e:Exception){error=mobileOperationError(e)}
                finally{busy=false}
            }
        }){Text("Передать")}},dismissButton={TextButton({consent=false}){Text("Отмена")}})
    LazyColumn(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(12.dp),contentPadding=PaddingValues(bottom=18.dp)){
        item {
            Text("Точная геопозиция нужна только во время записи на этом экране. До сохранения точки остаются в памяти и теряются при закрытии или пересоздании экрана.")
            Text(metres.toInt().toString()+" м · точек "+points.size,style=MaterialTheme.typography.headlineSmall)
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                Button({
                    error="";notice=""
                    if(recording) recording=false
                    else if(ContextCompat.checkSelfPermission(context,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED) recording=true
                    else launcher.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION))
                },enabled=!busy) {Text(if(recording)"Стоп" else if(points.isEmpty())"Начать запись" else "Продолжить")}
                if(!recording && points.isNotEmpty()) TextButton({confirmClose=true},enabled=!busy){Text("Сбросить")}
            }
            if(recording && points.isEmpty()) Text("Ждём сигнал GPS…")
            if(!recording && points.isNotEmpty()) {
                Text("Скрыть с каждого конца")
                AtlasChips(listOf("Не скрывать","200 м","500 м","1 км"),cutoff){if(!busy)cutoff=it}
                FilledTonalButton({consent=true},enabled=points.size>=2 && metres>2*hidden && !busy) {Text("Сохранить трек")}
                if(metres<=2*hidden) Text("Пройдите больше "+(2*hidden)+" м или выберите меньший отступ.")
            }
            if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
            if(notice.isNotEmpty()) Text(notice)
            TextButton({openSection(context,"routes")},enabled=!recording){Text("Мои маршруты и каталог →")}
        }
        items(saved,key={it.getString("id")}) { route ->
            ListItem(modifier=Modifier.clickable(enabled=!recording){openSection(context,"routes/"+route.getString("id"))},headlineContent={Text(route.optString("title"))},supportingContent={
                Text(route.optInt("distance_m").toString()+" м · набор высоты "+route.optInt("gain_m")+" м")
            })
        }
    }
}
